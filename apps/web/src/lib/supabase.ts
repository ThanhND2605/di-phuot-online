import type { AccountErrorKind, AccountTransport } from './account-transport';
import type { PassportFailureKind, PassportTransport } from './passport-transport';
import type { ConfirmedStamp } from '@phuot/shared';
import { createClient } from '@supabase/supabase-js';
import {
  RoomSchema,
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
  rpc(name: string, params: Record<string, string>): PromiseLike<Result>;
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
let lazyClient: SupabaseRoomClient | undefined;
function configuredClient(): SupabaseRoomClient {
  if (!isSupabaseConfigured()) throw new RoomTransportError('unconfigured');
  if (!lazyClient) {
    const client = createClient(
      import.meta.env.VITE_SUPABASE_URL!,
      import.meta.env.VITE_SUPABASE_ANON_KEY!,
    );
    // The adapter keeps the injectable interface independent of the SDK's generics.
    lazyClient = {
      auth: client.auth,
      rpc: (name, params) => client.rpc(name, params),
      channel: (name, options) => client.channel(name, options),
      removeChannel: (channel) =>
        client.removeChannel(channel as ReturnType<typeof client.channel>),
    };
  }
  return lazyClient;
}
export function createSupabaseRoomTransport(injected?: SupabaseRoomClient): RoomTransport {
  const client = () => injected ?? configuredClient();
  const rpc = async (name: string, params: Record<string, string>, nullable = false) => {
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
      const auth = client().auth;
      try {
        const session = await withTimeout(
          Promise.resolve(auth.getSession()).catch(() => {
            throw new RoomTransportError('auth');
          }),
        );
        if (session.error) throw new RoomTransportError('auth');
        if (session.data.session) return session.data.session.user.id;
        const anonymous = await withTimeout(
          Promise.resolve(auth.signInAnonymously()).catch(() => {
            throw new RoomTransportError('auth');
          }),
        );
        if (anonymous.error || !anonymous.data.user) throw new RoomTransportError('auth');
        return anonymous.data.user.id;
      } catch (e) {
        if (e instanceof RoomTransportError) throw e;
        throw new RoomTransportError('auth');
      }
    },
    createRoom: async (difficultyId) => (await rpc('create_room', { p_difficulty: difficultyId }))!,
    getRoom: (code) => rpc('get_room', { p_code: code }, true),
    startRoom: async (code) => (await rpc('start_room', { p_code: code }))!,
    joinChannel: async (code, me, handlers, hostId, options) => {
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

// P4A contracts: P4B will connect these narrow seams to the shared SDK client.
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
  void error;
  throw new Error('not implemented');
}
export function mapPostgrestError(error: PostgrestErrorLike, status: number): PassportFailureKind {
  void error;
  void status;
  throw new Error('not implemented');
}
export function mapStampRow(row: unknown): ConfirmedStamp {
  void row;
  throw new Error('not implemented');
}
export function createSupabaseAccountTransport(injected?: SupabaseAuthLike): AccountTransport {
  void injected;
  throw new Error('not implemented');
}
export function createSupabasePassportTransport(
  injected?: SupabasePassportClient,
): PassportTransport {
  void injected;
  throw new Error('not implemented');
}
