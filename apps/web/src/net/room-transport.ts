import {
  RoomSchema,
  SeasonIdSchema,
  seasonForMonth,
  type SeasonId,
  RideSnapshotSchema,
  type RideSnapshot,
  RoomCodeSchema,
  PresenceMemberSchema,
  ROOM_CODE_LENGTH,
  ROOM_SEED_MAX,
  generateRoomCode,
  lobbyMembers,
  checkJoin,
  type DifficultyId,
  type Room,
  type PresenceMember,
  type LobbyMember,
} from '@phuot/shared';

export type RoomError =
  | 'unconfigured'
  | 'auth'
  | 'network'
  | 'invalidCode'
  | 'notFound'
  | 'notStarted'
  | 'started'
  | 'full'
  | 'rateLimited'
  | 'notHost';
export class RoomTransportError extends Error {
  readonly code: RoomError;
  constructor(code: RoomError) {
    super(code);
    this.code = code;
    this.name = 'RoomTransportError';
  }
}
export type SignalKind = 'chat' | 'photo' | 'pose' | 'tandem' | 'horn' | 'duo';
export interface RoomSignal {
  kind: SignalKind;
  data: unknown;
}
export function isRoomSignal(value: unknown): value is RoomSignal {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const envelope = value as Record<string, unknown>;
  return (
    (envelope.kind === 'chat' ||
      envelope.kind === 'photo' ||
      envelope.kind === 'pose' ||
      envelope.kind === 'tandem' ||
      envelope.kind === 'horn' ||
      envelope.kind === 'duo') &&
    Object.hasOwn(envelope, 'data')
  );
}
export interface RoomChannel {
  updateMe?(me: PresenceMember): Promise<void>;
  leave(): Promise<void>;
  sendStart(): Promise<void>;
  // Optional so older lobby and ride channels remain usable.
  sendSignal?(kind: SignalKind, data: unknown): Promise<void>;
  sendRide?(snapshot: RideSnapshot): Promise<void>;
}
export interface RoomHandlers {
  onMembers(members: LobbyMember[]): void;
  onStart(): void;
  onSignal?(kind: SignalKind, data: unknown): void;
  onRide?(payload: unknown): void;
}
export interface RoomTransport {
  signIn(): Promise<string>;
  createRoom(difficultyId: DifficultyId, seasonId?: SeasonId): Promise<Room>;
  getRoom(code: string): Promise<Room | null>;
  startRoom(code: string): Promise<Room>;
  joinChannel(
    code: string,
    me: PresenceMember,
    handlers: RoomHandlers,
    hostId: string,
    options?: { rejoin?: boolean },
  ): Promise<RoomChannel>;
}
export async function withTimeout<T>(work: PromiseLike<T>, ms = 10_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(work),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new RoomTransportError('network')), ms);
      }),
    ]);
  } catch (error) {
    throw error instanceof RoomTransportError ? error : new RoomTransportError('network');
  } finally {
    clearTimeout(timer);
  }
}

export interface LocalStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export interface LocalBroadcastChannel {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage(data: unknown): void;
  close(): void;
}
export interface LocalRoomDeps {
  storage: LocalStorageLike;
  sessionStorage?: LocalStorageLike;
  createChannel(name: string): LocalBroadcastChannel;
  now(): number;
  randomBytes(n: number): Uint8Array;
  randomUUID(): string;
  setInterval(callback: () => void, ms: number): ReturnType<typeof setInterval>;
  clearInterval(id: ReturnType<typeof setInterval>): void;
}
// Dùng giờ Việt Nam để client và RPC chọn cùng mùa tại ranh giới tháng.
export function roomSeasonForClock(now: () => number): SeasonId {
  const month = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', month: 'numeric' }).format(
      new Date(now()),
    ),
  );
  return seasonForMonth(month);
}

const ROOMS_KEY = 'phuot-chibi:local-rooms';
const USER_KEY = 'phuot-chibi:local-user';
const StoredRoomsSchema = RoomSchema.extend({
  createdAt: PresenceMemberSchema.shape.joinedAt,
  startedAt: PresenceMemberSchema.shape.joinedAt.nullable(),
}).array();
const MessageSchema = PresenceMemberSchema.extend({
  type: PresenceMemberSchema.shape.nickname.refine((value) =>
    ['hello', 'beat', 'bye', 'start'].includes(value),
  ),
});
const RideMessageSchema = PresenceMemberSchema.pick({}).extend({
  type: PresenceMemberSchema.shape.nickname.refine((value) => value === 'ride'),
  payload: RideSnapshotSchema,
});
const DAY = 86_400_000;
export function createLocalRoomTransport(deps?: LocalRoomDeps): RoomTransport {
  const d: LocalRoomDeps = deps ?? {
    storage: localStorage,
    sessionStorage,
    createChannel: (name) => {
      const native = new BroadcastChannel(name);
      const adapter: LocalBroadcastChannel = {
        onmessage: null,
        postMessage: (data) => native.postMessage(data),
        close: () => native.close(),
      };
      native.onmessage = (event) => adapter.onmessage?.({ data: event.data as unknown });
      return adapter;
    },
    now: Date.now,
    randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)),
    randomUUID: () => crypto.randomUUID(),
    // Browser timers throw "Illegal invocation" when called as methods of this object.
    setInterval: (callback, ms) => setInterval(callback, ms),
    clearInterval: (id) => clearInterval(id),
  };
  let userId: string | undefined;
  const run = async <T>(fn: () => T | Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      throw e instanceof RoomTransportError ? e : new RoomTransportError('network');
    }
  };
  const read = () => {
    try {
      const parsed = StoredRoomsSchema.safeParse(JSON.parse(d.storage.getItem(ROOMS_KEY) ?? '[]'));
      if (!parsed.success) return [];
      const rooms = parsed.data.filter((room) => room.createdAt >= d.now() - DAY);
      const needsMigration = rooms.some((room) => room.seasonId === undefined);
      const migrated = rooms.map((room) => ({
        ...room,
        // Khớp migration SQL: mùa lúc tạo theo giờ Việt Nam, không phải lúc đọc.
        seasonId: room.seasonId ?? roomSeasonForClock(() => room.createdAt),
      }));
      // Lưu ngay cả phòng đang chạy để reload không suy mùa lại ở ranh giới tháng.
      if (needsMigration) d.storage.setItem(ROOMS_KEY, JSON.stringify(migrated));
      return migrated;
    } catch {
      return [];
    }
  };
  const validCode = (code: string) => {
    if (!RoomCodeSchema.safeParse(code).success) throw new RoomTransportError('invalidCode');
  };
  const transport: RoomTransport = {
    signIn: () =>
      run(() => {
        if (userId) return userId;
        const stored = d.sessionStorage?.getItem(USER_KEY);
        userId =
          stored && PresenceMemberSchema.shape.userId.safeParse(stored).success
            ? stored
            : d.randomUUID();
        d.sessionStorage?.setItem(USER_KEY, userId);
        return userId;
      }),
    createRoom: (difficultyId, seasonId) =>
      run(async () => {
        const hostId = await transport.signIn();
        if (!RoomSchema.shape.difficultyId.safeParse(difficultyId).success)
          throw new RoomTransportError('network');
        if (seasonId !== undefined && !SeasonIdSchema.safeParse(seasonId).success)
          throw new RoomTransportError('network');
        const rooms = read();
        if (
          rooms.filter((r) => r.hostId === hostId && r.createdAt >= d.now() - 3_600_000).length >= 5
        )
          throw new RoomTransportError('rateLimited');
        for (let attempt = 0; attempt < 10; attempt++) {
          const code = generateRoomCode(d.randomBytes(ROOM_CODE_LENGTH));
          if (rooms.some((r) => r.code === code)) continue;
          const bytes = d.randomBytes(4);
          const seed =
            (bytes[0]! * 0x1000000 + bytes[1]! * 0x10000 + bytes[2]! * 0x100 + bytes[3]!) %
            (ROOM_SEED_MAX + 1);
          const room: Room = {
            code,
            hostId,
            difficultyId,
            seed,
            status: 'lobby',
            seasonId: seasonId ?? roomSeasonForClock(d.now),
          };
          d.storage.setItem(
            ROOMS_KEY,
            JSON.stringify([...rooms, { ...room, createdAt: d.now(), startedAt: null }]),
          );
          return room;
        }
        throw new RoomTransportError('network');
      }),
    getRoom: (code) =>
      run(() => {
        validCode(code);
        const room = read().find((r) => r.code === code);
        if (!room) return null;
        const { createdAt, startedAt, ...value } = room;
        void createdAt;
        void startedAt;
        return value;
      }),
    startRoom: (code) =>
      run(async () => {
        validCode(code);
        const id = await transport.signIn();
        const rooms = read();
        const room = rooms.find((r) => r.code === code);
        if (!room) throw new RoomTransportError('notFound');
        if (room.hostId !== id) throw new RoomTransportError('notHost');
        if (room.status === 'lobby') {
          room.status = 'riding';
          room.startedAt = d.now();
          d.storage.setItem(ROOMS_KEY, JSON.stringify(rooms));
        }
        return RoomSchema.parse({
          code: room.code,
          hostId: room.hostId,
          difficultyId: room.difficultyId,
          seasonId: room.seasonId,
          seed: room.seed,
          status: room.status,
        });
      }),
    joinChannel: (code, me, handlers, hostId, options) =>
      run(async () => {
        validCode(code);
        if (!PresenceMemberSchema.safeParse(me).success) throw new RoomTransportError('network');
        const identity = { userId: me.userId, joinedAt: me.joinedAt };
        const channel = d.createChannel(`phuot-chibi:room:${code}`);
        const peers = new Map<string, { member: PresenceMember; seen: number }>();
        let active = false;
        let closed = false;
        let interval: ReturnType<typeof setInterval> | undefined;
        const members = () =>
          lobbyMembers(Object.fromEntries([...peers].map(([id, p]) => [id, [p.member]])), hostId);
        const notify = () => {
          if (active && !closed) handlers.onMembers(members());
        };
        const send = (type: string) => channel.postMessage({ ...me, type });
        const leave = async () => {
          if (closed) return;
          closed = true;
          active = false;
          if (interval !== undefined) d.clearInterval(interval);
          try {
            send('bye');
          } finally {
            channel.onmessage = null;
            channel.close();
          }
        };
        channel.onmessage = (event) => {
          if (closed) return;
          if (
            typeof event.data === 'object' &&
            event.data !== null &&
            'type' in event.data &&
            event.data.type === 'signal'
          ) {
            if (active && 'payload' in event.data && isRoomSignal(event.data.payload)) {
              handlers.onSignal?.(event.data.payload.kind, event.data.payload.data);
            }
            return;
          }
          // Ride envelopes have their own schema; they must never enter Presence handling.
          const ride = RideMessageSchema.safeParse(event.data);
          if (ride.success) {
            if (active) handlers.onRide?.(ride.data.payload);
            return;
          }
          const result = MessageSchema.safeParse(event.data);
          if (!result.success) return;
          const { type, ...member } = result.data;
          if (type === 'start') {
            if (active) handlers.onStart();
            return;
          }
          if (type === 'hello') {
            if (active) send('beat');
            return;
          }
          if (type === 'bye') peers.delete(member.userId);
          else {
            peers.set(member.userId, { member, seen: d.now() });
          }
          notify();
        };
        try {
          send('hello');
          await withTimeout(new Promise<void>((resolve) => setTimeout(resolve, 300)));
          const room = await transport.getRoom(code);
          const check = checkJoin({
            room,
            members: members(),
            userId: me.userId,
            rejoin: options?.rejoin,
          });
          if (check !== 'ok') throw new RoomTransportError(check);
          active = true;
          peers.set(me.userId, { member: me, seen: d.now() });
          send('beat');
          notify();
          interval = d.setInterval(() => {
            peers.set(me.userId, { member: me, seen: d.now() });
            for (const [id, peer] of peers) if (d.now() - peer.seen > 4000) peers.delete(id);
            send('beat');
            notify();
          }, 1000);
          return {
            updateMe: (next) =>
              run(() => {
                const parsed = PresenceMemberSchema.safeParse(next);
                if (
                  closed ||
                  !parsed.success ||
                  parsed.data.userId !== identity.userId ||
                  parsed.data.joinedAt !== identity.joinedAt
                )
                  throw new RoomTransportError('network');
                // Heartbeats must retain the updated payload, including after peers reconnect.
                me = parsed.data;
                peers.set(me.userId, { member: me, seen: d.now() });
                send('beat');
                notify();
              }),
            leave: () => run(leave),
            sendSignal: (kind, data) =>
              run(() => {
                if (closed) throw new RoomTransportError('network');
                channel.postMessage({ type: 'signal', payload: { kind, data } });
                // Native BroadcastChannel excludes its sender; match Supabase self echo.
                handlers.onSignal?.(kind, data);
              }),
            sendRide: (snapshot) =>
              run(() => {
                if (closed) throw new RoomTransportError('network');
                channel.postMessage({ type: 'ride', payload: snapshot });
                // BroadcastChannel excludes its sender; match Supabase self:true synchronously.
                handlers.onRide?.(snapshot);
              }),
            sendStart: () =>
              run(() => {
                if (closed) throw new RoomTransportError('network');
                send('start');
                handlers.onStart();
              }),
          };
        } catch (e) {
          await leave();
          throw e;
        }
      }),
  };
  return transport;
}
