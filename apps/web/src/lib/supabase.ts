import {
  AccountTransportError,
  type AccountErrorKind,
  type AccountSession,
  type AccountTransport,
} from './account-transport';
import {
  PassportTransportError,
  type PassportFailureKind,
  type PassportTransport,
} from './passport-transport';
import type { ConfirmedStamp } from '@phuot/shared';
import { normalizeSearchQuery, SearchReplySchema } from '@phuot/shared';
import { createClient } from '@supabase/supabase-js';
import {
  RoomSchema,
  PresenceMemberSchema,
  SeasonIdSchema,
  parseConfirmedStamp,
  stampKeyId,
  lobbyMembers,
  checkJoin,
  type RideSnapshot,
  type Room,
  type PresenceMember,
} from '@phuot/shared';
import {
  RoomTransportError,
  isRoomSignal,
  type RoomSignal,
  withTimeout,
  type RoomError,
  type RoomTransport,
} from '../net/room-transport';

interface Result {
  data: unknown;
  error: { message: string } | null;
}
export interface SupabaseRoomChannel {
  on(
    type: 'presence' | 'broadcast',
    filter: { event: string },
    callback: (message: { payload: unknown }) => void,
  ): SupabaseRoomChannel;
  subscribe(callback: (status: string) => void): SupabaseRoomChannel;
  presenceState(): Record<string, readonly unknown[]>;
  track(member: PresenceMember): PromiseLike<string>;
  untrack(): PromiseLike<string>;
  send(
    message:
      | { type: 'broadcast'; event: 'start'; payload: Record<string, never> }
      | { type: 'broadcast'; event: 'ride'; payload: RideSnapshot }
      | { type: 'broadcast'; event: 'signal'; payload: RoomSignal },
  ): PromiseLike<string>;
}
export interface SupabaseRoomClient {
  auth: {
    getSession(): PromiseLike<{
      data: { session: { user: { id: string } } | null };
      error: unknown;
    }>;
    signInAnonymously(): PromiseLike<{ data: { user: { id: string } | null }; error: unknown }>;
  };
  rpc(name: string, params: Record<string, string | null>): PromiseLike<Result>;
  channel(
    name: string,
    options: { config: { presence: { key: string }; broadcast: { self: boolean } } },
  ): SupabaseRoomChannel;
  removeChannel(channel: SupabaseRoomChannel): PromiseLike<unknown>;
}
export function mapRoomRow(row: unknown): Room {
  if (typeof row !== 'object' || row === null) throw new RoomTransportError('network');
  const value = row as Record<string, unknown>;
  const parsed = RoomSchema.safeParse({
    code: value.code,
    hostId: value.host_id,
    difficultyId: value.difficulty_id,
    ...(value.season_id === undefined ? {} : { seasonId: value.season_id }),
    seed: value.seed,
    status: value.status,
  });
  if (!parsed.success) throw new RoomTransportError('network');
  return parsed.data;
}
export function mapServerError(error: { message: string }): RoomError {
  switch (error.message.trim()) {
    case 'rate_limited':
      return 'rateLimited';
    case 'room_not_found':
      return 'notFound';
    case 'not_host':
      return 'notHost';
    case 'invalid_code':
      return 'invalidCode';
    case 'not_authenticated':
      return 'auth';
    default:
      return 'network';
  }
}
export function isSupabaseConfigured(): boolean {
  return Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);
}
export interface SupabaseYouTubeSearchClient {
  auth: Pick<SupabaseAuthLike, 'getSession' | 'signInAnonymously'>;
  functions: {
    invoke(
      name: string,
      options: { body: { query: string }; signal: AbortSignal },
    ): PromiseLike<{
      data: unknown;
      error: unknown;
    }>;
  };
}
type ConfiguredClient = SupabaseRoomClient &
  SupabasePassportClient &
  SupabaseYouTubeSearchClient & { auth: SupabaseAuthLike };
let lazyClient: ConfiguredClient | undefined;
function configuredClient(): ConfiguredClient {
  if (!isSupabaseConfigured()) throw new RoomTransportError('unconfigured');
  if (!lazyClient) {
    const client = createClient(
      import.meta.env.VITE_SUPABASE_URL!,
      import.meta.env.VITE_SUPABASE_ANON_KEY!,
    );
    // The adapter keeps the injectable interface independent of the SDK's generics.
    lazyClient = {
      auth: client.auth,
      functions: client.functions,
      insertStamps: (rows, options) => client.from('passport_stamps').upsert([...rows], options),
      selectStamps: (userId) =>
        client
          .from('passport_stamps')
          .select('network_id,segment_id,stop_id,visited_at,created_at')
          .eq('user_id', userId),
      rpc: (name, params) => client.rpc(name, params),
      channel: (name, options) => client.channel(name, options),
      removeChannel: (channel) =>
        client.removeChannel(channel as ReturnType<typeof client.channel>),
    };
  }
  return lazyClient;
}

export function createSupabaseYouTubeSearchTransport(
  injected?: SupabaseYouTubeSearchClient,
): import('./youtube-search-transport').YouTubeSearchTransport {
  return {
    search: async (query, signal) => {
      if (!injected && !isSupabaseConfigured()) return { status: 'error', reason: 'notConfigured' };
      const normalized = normalizeSearchQuery(query);
      if (normalized === null) return { status: 'error', reason: 'badQuery' };
      const client = injected ?? configuredClient();
      try {
        await ensureAuthSession(client.auth);
      } catch {
        return { status: 'error', reason: 'unauthorized' };
      }
      if (signal?.aborted) throw new DOMException('The operation was aborted', 'AbortError');
      const controller = new AbortController();
      let rejectAbort: ((error: DOMException) => void) | undefined;
      const callerAbort = new Promise<never>((_, reject) => {
        rejectAbort = reject;
      });
      const abort = () => {
        controller.abort(signal?.reason);
        rejectAbort?.(new DOMException('The operation was aborted', 'AbortError'));
      };
      signal?.addEventListener('abort', abort, { once: true });
      let rejectTimeout: ((error: Error) => void) | undefined;
      const timeout = new Promise<never>((_, reject) => {
        rejectTimeout = reject;
      });
      const timer = setTimeout(() => {
        controller.abort();
        rejectTimeout?.(new Error('youtube-search timeout'));
      }, 10_000);
      try {
        const result = await Promise.race([
          Promise.resolve().then(() =>
            client.functions.invoke('youtube-search', {
              body: { query: query.trim() },
              signal: controller.signal,
            }),
          ),
          timeout,
          callerAbort,
        ]);
        if (signal?.aborted) throw new DOMException('The operation was aborted', 'AbortError');
        if (result.error) return { status: 'error', reason: 'upstream' };
        const parsed = SearchReplySchema.safeParse(result.data);
        return parsed.success ? parsed.data : { status: 'error', reason: 'upstream' };
      } catch {
        if (signal?.aborted) throw new DOMException('The operation was aborted', 'AbortError');
        return { status: 'error', reason: 'upstream' };
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
      }
    },
  };
}
export function createSupabaseRoomTransport(injected?: SupabaseRoomClient): RoomTransport {
  const client = () => injected ?? configuredClient();
  const rpc = async (name: string, params: Record<string, string | null>, nullable = false) => {
    const result = await withTimeout(client().rpc(name, params));
    if (result.error) throw new RoomTransportError(mapServerError(result.error));
    // PostgREST returns a NULL composite as an object whose fields are all null.
    const empty =
      typeof result.data === 'object' &&
      (result.data === null || Object.values(result.data).every((value) => value === null));
    if (nullable && empty) return null;
    return mapRoomRow(result.data);
  };
  const transport: RoomTransport = {
    signIn: async () => {
      try {
        return (await ensureAuthSession(client().auth)).id;
      } catch (error) {
        if (error instanceof SessionCreationError) throw new RoomTransportError(error.roomCode);
        throw error;
      }
    },
    createRoom: async (difficultyId, seasonId) => {
      if (seasonId !== undefined && !SeasonIdSchema.safeParse(seasonId).success)
        throw new RoomTransportError('network');
      return (await rpc('create_room', {
        p_difficulty: difficultyId,
        ...(seasonId === undefined ? {} : { p_season: seasonId }),
      }))!;
    },
    getRoom: (code) => rpc('get_room', { p_code: code }, true),
    startRoom: async (code) => (await rpc('start_room', { p_code: code }))!,
    joinChannel: async (code, me, handlers, hostId, options) => {
      if (!PresenceMemberSchema.safeParse(me).success) throw new RoomTransportError('network');
      const identity = { userId: me.userId, joinedAt: me.joinedAt };
      const c = client();
      const channel = c.channel(`room:${code}`, {
        config: { presence: { key: me.userId }, broadcast: { self: true } },
      });
      let closed = false;
      let subscribed = false;
      let synced = false;
      let joined = false;
      let rejectJoin: (error: RoomTransportError) => void = () => {};
      const failure = new Promise<never>((_, reject) => {
        rejectJoin = reject;
      });
      const leave = async () => {
        if (closed) return;
        closed = true;
        try {
          await withTimeout(channel.untrack());
        } finally {
          await withTimeout(c.removeChannel(channel));
        }
      };
      try {
        const ready = new Promise<void>((resolve) => {
          channel
            .on('presence', { event: 'sync' }, () => {
              if (closed || !subscribed) return;
              handlers.onMembers(lobbyMembers(channel.presenceState(), hostId));
              if (!synced) {
                synced = true;
                resolve();
              }
            })
            .on('broadcast', { event: 'signal' }, (message) => {
              if (!closed && isRoomSignal(message.payload)) {
                handlers.onSignal?.(message.payload.kind, message.payload.data);
              }
            })
            .on('broadcast', { event: 'ride' }, (message) => {
              // Preserve raw payloads: the ride synchronizer owns validation and self filtering.
              if (!closed) handlers.onRide?.(message.payload);
            })
            .on('broadcast', { event: 'start' }, () => {
              if (!closed) handlers.onStart();
            });
          channel.subscribe((status) => {
            if (closed) return;
            if (status === 'SUBSCRIBED') {
              if (subscribed && joined) {
                void (async () => {
                  try {
                    await withTimeout(channel.track(me));
                  } catch {
                    // Presence recovery is best effort; still reconcile the room.
                  }
                  // onStart always verifies with the server, so redundant calls are harmless.
                  if (!closed) handlers.onStart();
                })();
              }
              subscribed = true;
            }
            if (
              !joined &&
              (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED')
            )
              rejectJoin(new RoomTransportError('network'));
          });
        });
        await withTimeout(
          Promise.race([
            failure,
            (async () => {
              await ready;
              const room = await transport.getRoom(code);
              if (closed) throw new RoomTransportError('network');
              const check = checkJoin({
                room,
                members: lobbyMembers(channel.presenceState(), hostId),
                userId: me.userId,
                rejoin: options?.rejoin,
              });
              if (check !== 'ok') throw new RoomTransportError(check);
              const result = await withTimeout(channel.track(me));
              if (result !== 'ok') throw new RoomTransportError('network');
            })(),
          ]),
        );
        joined = true;
        return {
          updateMe: protect(async (next) => {
            const parsed = PresenceMemberSchema.safeParse(next);
            if (
              closed ||
              !parsed.success ||
              parsed.data.userId !== identity.userId ||
              parsed.data.joinedAt !== identity.joinedAt
            )
              throw new RoomTransportError('network');
            // track replaces Presence, so always retain identity and the complete member payload.
            me = parsed.data;
            const status = await withTimeout(channel.track(me));
            if (status !== 'ok') throw new RoomTransportError('network');
          }),
          leave: protect(leave),
          sendSignal: protect(async (kind, data) => {
            if (closed) throw new RoomTransportError('network');
            const status = await withTimeout(
              channel.send({ type: 'broadcast', event: 'signal', payload: { kind, data } }),
            );
            if (status !== 'ok') throw new RoomTransportError('network');
          }),
          sendRide: protect(async (snapshot) => {
            if (closed) throw new RoomTransportError('network');
            const status = await withTimeout(
              channel.send({ type: 'broadcast', event: 'ride', payload: snapshot }),
            );
            if (status !== 'ok') throw new RoomTransportError('network');
          }),
          sendStart: protect(async () => {
            if (closed) throw new RoomTransportError('network');
            const status = await withTimeout(
              channel.send({ type: 'broadcast', event: 'start', payload: {} }),
            );
            if (status !== 'ok') throw new RoomTransportError('network');
          }),
        };
      } catch (error) {
        rejectJoin(new RoomTransportError('network'));
        // Start removal immediately even if untrack cannot complete.
        closed = true;
        await withTimeout(c.removeChannel(channel));
        throw error instanceof RoomTransportError ? error : new RoomTransportError('network');
      }
    },
  };
  const protect =
    <Args extends unknown[], Result>(fn: (...args: Args) => Promise<Result>) =>
    async (...args: Args): Promise<Result> => {
      try {
        return await fn(...args);
      } catch (error) {
        throw error instanceof RoomTransportError ? error : new RoomTransportError('network');
      }
    };
  return {
    signIn: protect(transport.signIn),
    createRoom: protect(transport.createRoom),
    getRoom: protect(transport.getRoom),
    startRoom: protect(transport.startRoom),
    joinChannel: protect(transport.joinChannel),
  };
}

// Narrow injectable interfaces keep SDK generics out of callers and tests.
export type SupabaseUserLike = { id: string; email?: string | null; is_anonymous?: boolean };
export type AuthErrorLike = { message: string; code?: string; status?: number; name?: string };
export interface SupabaseAuthLike {
  getSession(): PromiseLike<{
    data: { session: { user: SupabaseUserLike } | null };
    error: unknown;
  }>;
  signInAnonymously(): PromiseLike<{
    data: { user: SupabaseUserLike | null };
    error: AuthErrorLike | null;
  }>;
  updateUser(attrs: { email?: string; password?: string }): PromiseLike<{
    data: { user: SupabaseUserLike | null };
    error: AuthErrorLike | null;
  }>;
  signInWithPassword(c: { email: string; password: string }): PromiseLike<{
    data: { user: SupabaseUserLike | null };
    error: AuthErrorLike | null;
  }>;
  signOut(o: { scope: 'local' }): PromiseLike<{ error: AuthErrorLike | null }>;
  onAuthStateChange(cb: (event: string, session: { user: SupabaseUserLike } | null) => void): {
    data: { subscription: { unsubscribe(): void } };
  };
}
export type PostgrestErrorLike = { message: string; code?: string };
export type StampInsertRow = {
  user_id: string;
  network_id: string;
  segment_id: string;
  stop_id: string;
  visited_at: string;
};
export interface SupabasePassportClient {
  auth: Pick<SupabaseAuthLike, 'getSession'>;
  insertStamps(
    rows: readonly StampInsertRow[],
    options: {
      onConflict: 'user_id,network_id,segment_id,stop_id';
      ignoreDuplicates: true;
    },
  ): PromiseLike<{ error: PostgrestErrorLike | null; status: number }>;
  selectStamps(userId: string): PromiseLike<{
    data: unknown;
    error: PostgrestErrorLike | null;
    status: number;
  }>;
}
export function mapAuthError(error: AuthErrorLike): AccountErrorKind {
  if (
    error.status === 429 ||
    error.code === 'over_request_rate_limit' ||
    error.code === 'over_email_send_rate_limit'
  )
    return 'rateLimited';
  if (error.status === 0 || error.name === 'AuthRetryableFetchError') return 'network';
  switch (error.code) {
    case 'email_exists':
    case 'user_already_exists':
    case 'identity_already_exists':
      return 'emailTaken';
    case 'email_address_invalid':
      return 'invalidEmail';
    case 'weak_password':
      return 'weakPassword';
    case 'invalid_credentials':
      return 'invalidCredentials';
    case 'email_not_confirmed':
      return 'emailNotConfirmed';
    default:
      return 'unknown';
  }
}
export function mapPostgrestError(error: PostgrestErrorLike, status: number): PassportFailureKind {
  if (status === 401 || error.code === 'PGRST301') return 'auth';
  if (status === 429) return 'rateLimited';
  if (status === 0 || status >= 500) return 'network';
  if (status === 403 || error.code === '42501') return 'forbidden';
  return 'invalid';
}
export function mapStampRow(row: unknown): ConfirmedStamp {
  try {
    if (typeof row !== 'object' || row === null) throw new Error('Invalid stamp row');
    const value = row as Record<string, unknown>;
    // PostgREST offsets and microseconds must become the shared schema's UTC timestamps.
    const timestamp = (input: unknown) => {
      if (typeof input !== 'string') throw new Error('Invalid stamp timestamp');
      return new Date(input).toISOString();
    };
    return parseConfirmedStamp({
      networkId: value.network_id,
      segmentId: value.segment_id,
      stopId: value.stop_id,
      visitedAt: timestamp(value.visited_at),
      createdAt: timestamp(value.created_at),
    });
  } catch {
    throw new PassportTransportError('invalid');
  }
}

class SessionCreationError extends Error {
  readonly roomCode: 'auth' | 'network';
  readonly accountKind: AccountErrorKind;
  constructor(roomCode: 'auth' | 'network', accountKind: AccountErrorKind) {
    super(accountKind);
    this.roomCode = roomCode;
    this.accountKind = accountKind;
  }
}
// Share the whole read/create operation: a second caller must not create a competing guest.
// Keep error meanings independent of whichever transport starts the flight first.
const sessionFlights = new WeakMap<object, Promise<SupabaseUserLike>>();
function ensureAuthSession(auth: SupabaseRoomClient['auth']): Promise<SupabaseUserLike> {
  const existing = sessionFlights.get(auth);
  if (existing) return existing;
  const request = async <T>(work: () => PromiseLike<T>): Promise<T> => {
    try {
      return await withTimeout(
        Promise.resolve()
          .then(work)
          .catch(() => {
            throw new RoomTransportError('auth');
          }),
      );
    } catch (error) {
      throw new SessionCreationError(
        error instanceof RoomTransportError && error.code === 'network' ? 'network' : 'auth',
        'network',
      );
    }
  };
  const flight = (async () => {
    const session = await request(() => auth.getSession());
    if (session.error) throw new SessionCreationError('auth', 'network');
    if (session.data.session) return session.data.session.user;
    const anonymous = await request(() => auth.signInAnonymously());
    if (anonymous.error) {
      const error = anonymous.error;
      const kind =
        typeof error === 'object' &&
        error !== null &&
        'message' in error &&
        typeof error.message === 'string'
          ? mapAuthError(error as AuthErrorLike)
          : 'unknown';
      throw new SessionCreationError('auth', kind);
    }
    if (!anonymous.data.user) throw new SessionCreationError('auth', 'unknown');
    return anonymous.data.user;
  })().finally(() => sessionFlights.delete(auth));
  sessionFlights.set(auth, flight);
  return flight;
}
function accountSession(user: SupabaseUserLike): AccountSession {
  return { userId: user.id, email: user.email || null, isAnonymous: user.is_anonymous === true };
}

// Invoke inside the boundary as well, so synchronous SDK failures are network failures too.
async function accountRequest<T>(work: () => PromiseLike<T>): Promise<T> {
  try {
    return await withTimeout(Promise.resolve().then(work));
  } catch {
    throw new AccountTransportError('network');
  }
}
export function createSupabaseAccountTransport(injected?: SupabaseAuthLike): AccountTransport {
  const auth = () => {
    if (!injected && !isSupabaseConfigured()) throw new AccountTransportError('unconfigured');
    return injected ?? configuredClient().auth;
  };
  const read = async () => {
    const result = await accountRequest(() => auth().getSession());
    if (result.error) throw new AccountTransportError('network');
    return result.data.session?.user ?? null;
  };
  const requireUser = (result: {
    data: { user: SupabaseUserLike | null };
    error: AuthErrorLike | null;
  }) => {
    if (result.error) throw new AccountTransportError(mapAuthError(result.error));
    if (!result.data.user) throw new AccountTransportError('unknown');
    return result.data.user;
  };
  const credentials = (email: string, password: string) => {
    if (!email.trim()) throw new AccountTransportError('invalidEmail');
    if (!password) throw new AccountTransportError('weakPassword');
    return { email: email.trim(), password };
  };
  return {
    currentSession: async () => {
      auth();
      const user = await read();
      return user ? accountSession(user) : null;
    },
    ensureSession: async () => {
      const a = auth();
      try {
        return accountSession(await ensureAuthSession(a));
      } catch (error) {
        throw new AccountTransportError(
          error instanceof SessionCreationError ? error.accountKind : 'network',
        );
      }
    },
    upgrade: async (email, password) => {
      const c = credentials(email, password);
      const a = auth();
      const original = await read();
      if (!original) throw new AccountTransportError('noSession');
      const update = async (attrs: { email?: string; password?: string }) => {
        const user = requireUser(await accountRequest(() => a.updateUser(attrs)));
        // Linking credentials must never move this passport to another identity.
        if (user.id !== original.id) throw new AccountTransportError('userChanged');
        return user;
      };
      // A successful email step survives a password failure in the SDK session.
      const linkingEmail = original.email !== c.email;
      if (linkingEmail) await update({ email: c.email });
      try {
        return accountSession(await update({ password: c.password }));
      } catch (error) {
        if (
          !linkingEmail ||
          (error instanceof AccountTransportError &&
            (error.kind === 'userChanged' || error.kind === 'weakPassword'))
        )
          throw error;
        throw new AccountTransportError('passwordNotSet');
      }
    },
    setPassword: async (password) => {
      if (!password) throw new AccountTransportError('weakPassword');
      const a = auth();
      const original = await read();
      if (!original?.email) throw new AccountTransportError('noSession');
      const user = requireUser(await accountRequest(() => a.updateUser({ password })));
      if (user.id !== original.id) throw new AccountTransportError('userChanged');
      return accountSession(user);
    },
    signIn: async (email, password) => {
      const c = credentials(email, password);
      const a = auth();
      return accountSession(requireUser(await accountRequest(() => a.signInWithPassword(c))));
    },
    signOut: async () => {
      const a = auth();
      const result = await accountRequest(() => a.signOut({ scope: 'local' }));
      if (result.error) throw new AccountTransportError(mapAuthError(result.error));
    },
    onSessionChange: (listener) => {
      const { data } = auth().onAuthStateChange((_event, session) => {
        listener(session ? accountSession(session.user) : null);
      });
      return () => data.subscription.unsubscribe();
    },
  };
}
async function passportRequest<T>(work: () => PromiseLike<T>): Promise<T> {
  try {
    return await withTimeout(Promise.resolve().then(work));
  } catch {
    throw new PassportTransportError('network');
  }
}
export function createSupabasePassportTransport(
  injected?: SupabasePassportClient,
): PassportTransport {
  const client = () => {
    if (!injected && !isSupabaseConfigured()) throw new PassportTransportError('unconfigured');
    return injected ?? configuredClient();
  };
  const fetchStamps: PassportTransport['fetchStamps'] = async (userId) => {
    const c = client();
    const result = await passportRequest(() => c.selectStamps(userId));
    if (result.error)
      throw new PassportTransportError(mapPostgrestError(result.error, result.status));
    if (!Array.isArray(result.data)) throw new PassportTransportError('invalid');
    return result.data.map(mapStampRow);
  };
  return {
    fetchStamps,
    sendStamps: async (userId, stamps) => {
      const c = client();
      const session = await passportRequest(() => c.auth.getSession());
      if (session.error) throw new PassportTransportError('network');
      // Never relabel A's pending stamps after a session has switched to B.
      if (session.data.session?.user.id !== userId)
        throw new PassportTransportError('userMismatch');
      if (stamps.length) {
        const result = await passportRequest(() =>
          c.insertStamps(
            stamps.map((stamp) => ({
              user_id: userId,
              network_id: stamp.networkId,
              segment_id: stamp.segmentId,
              stop_id: stamp.stopId,
              visited_at: stamp.visitedAt,
            })),
            { onConflict: 'user_id,network_id,segment_id,stop_id', ignoreDuplicates: true },
          ),
        );
        // A duplicate is only success once every requested key is confirmed by the server.
        if (result.error && result.error.code !== '23505') {
          throw new PassportTransportError(mapPostgrestError(result.error, result.status));
        }
      }
      const confirmed = await fetchStamps(userId);
      const keys = new Set(confirmed.map(stampKeyId));
      if (stamps.some((stamp) => !keys.has(stampKeyId(stamp))))
        throw new PassportTransportError('invalid');
      return confirmed;
    },
  };
}
