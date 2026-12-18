import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoreApi } from 'zustand/vanilla';
import { createRoomStore, type RoomStoreState } from './room-store';
import type { Room, PresenceMember } from '@phuot/shared';
import {
  createLocalRoomTransport,
  isRoomSignal,
  type LocalBroadcastChannel,
  type LocalRoomDeps,
  type RoomChannel,
  type RoomHandlers,
  type RoomTransport,
} from './room-transport';
import {
  createSupabaseRoomTransport,
  type SupabaseRoomChannel,
  type SupabaseRoomClient,
} from '../lib/supabase';

const host = '00000000-0000-4000-8000-000000000001';
const guest = '00000000-0000-4000-8000-000000000002';
const newcomer = '00000000-0000-4000-8000-000000000003';
const me: PresenceMember = { userId: host, nickname: 'Minh', joinedAt: 0 };
type SignalKind = 'chat' | 'photo' | 'pose' | 'tandem';
const data = { arbitrary: ['transport does not validate data'] };
const row = { code: 'ABC234', host_id: host, difficulty_id: 'real', seed: 777, status: 'lobby' };

// Structural test-first contracts: exercise real implementations without requiring missing exports.
interface SignalChannel extends RoomChannel {
  sendSignal(kind: SignalKind, data: unknown): Promise<void>;
}
interface SignalHandlers extends RoomHandlers {
  onSignal(kind: SignalKind, data: unknown): void;
}
interface SignalTransport extends Omit<RoomTransport, 'joinChannel'> {
  joinChannel(
    code: string,
    member: PresenceMember,
    handlers: SignalHandlers,
    hostId: string,
    options?: { rejoin?: boolean },
  ): Promise<SignalChannel>;
}
const handlers = () => ({
  onMembers: vi.fn<RoomHandlers['onMembers']>(),
  onStart: vi.fn<RoomHandlers['onStart']>(),
  onSignal: vi.fn<SignalHandlers['onSignal']>(),
});
function fakeSupabase() {
  const callbacks = new Map<string, (message?: unknown) => void>();
  let status = (_value: string) => {
    void _value;
  };
  const channel = {
    on: vi.fn(
      (
        type: 'presence' | 'broadcast',
        filter: { event: string },
        callback: (message?: unknown) => void,
      ): SupabaseRoomChannel => {
        callbacks.set(`${type}:${filter.event}`, callback);
        return channel;
      },
    ),
    subscribe: vi.fn((callback: (value: string) => void): SupabaseRoomChannel => {
      status = callback;
      return channel;
    }),
    presenceState: () => ({}),
    track: vi.fn(async () => 'ok'),
    untrack: vi.fn(async () => 'ok'),
    send: vi.fn<SupabaseRoomChannel['send']>().mockResolvedValue('ok'),
  } satisfies SupabaseRoomChannel;
  const client = {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { user: { id: host } } }, error: null })),
      signInAnonymously: vi.fn(async () => ({ data: { user: { id: guest } }, error: null })),
    },
    rpc: vi.fn(async (): Promise<{ data: unknown; error: null }> => ({ data: row, error: null })),
    channel: vi.fn(() => channel),
    removeChannel: vi.fn(async () => 'ok'),
  } satisfies SupabaseRoomClient;
  return {
    client,
    channel,
    callbacks,
    ready: () => {
      status('SUBSCRIBED');
      callbacks.get('presence:sync')?.();
    },
  };
}
async function supabaseJoined() {
  const fake = fakeSupabase();
  const h = handlers();
  const transport = createSupabaseRoomTransport(fake.client) as SignalTransport;
  const joining = transport.joinChannel(row.code, me, h, host);
  fake.ready();
  return { fake, h, channel: await joining };
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function localTabs() {
  const rooms = new Map<string, string>();
  const channels = new Map<string, Set<LocalBroadcastChannel>>();
  let counter = 0;
  const make = (id: string) => {
    const session = new Map<string, string>();
    const deps: LocalRoomDeps = {
      storage: {
        getItem: (key) => rooms.get(key) ?? null,
        setItem: (key, value) => {
          rooms.set(key, value);
        },
      },
      sessionStorage: {
        getItem: (key) => session.get(key) ?? null,
        setItem: (key, value) => {
          session.set(key, value);
        },
      },
      createChannel: (name) => {
        const peers = channels.get(name) ?? new Set<LocalBroadcastChannel>();
        channels.set(name, peers);
        const channel: LocalBroadcastChannel = {
          onmessage: null,
          postMessage: (data) => {
            // Native BroadcastChannel excludes its sender; transport must implement self echo.
            for (const peer of [...peers]) {
              if (peer !== channel) peer.onmessage?.({ data: structuredClone(data) });
            }
          },
          close: () => {
            peers.delete(channel);
          },
        };
        peers.add(channel);
        return channel;
      },
      now: Date.now,
      randomUUID: () => id,
      randomBytes: (n) => new Uint8Array(n).fill(++counter),
      setInterval: (callback, ms) => setInterval(callback, ms),
      clearInterval: (timer) => clearInterval(timer),
    };
    return createLocalRoomTransport(deps) as SignalTransport;
  };
  return { a: make(host), b: make(guest), c: make(newcomer) };
}
async function localJoin(
  transport: SignalTransport,
  code: string,
  member: PresenceMember,
  h: SignalHandlers,
  options?: { rejoin?: boolean },
) {
  const joining = transport.joinChannel(code, member, h, host, options);
  // Attach a rejection handler before advancing time so an expected red test is not unhandled.
  const settled = joining.then(
    (channel) => ({ channel, error: undefined }),
    (error: unknown) => ({ channel: undefined, error }),
  );
  await vi.advanceTimersByTimeAsync(300);
  const result = await settled;
  if (!result.channel) throw result.error;
  return result.channel;
}

describe('T31 tandem signal transport', () => {
  it('accepts tandem envelopes without validating protocol data', () => {
    expect(isRoomSignal({ kind: 'tandem', data })).toBe(true);
    expect(isRoomSignal({ kind: 'tandem' })).toBe(false);
    expect(isRoomSignal({ kind: 'unknown', data })).toBe(false);
  });
  it('Supabase forwards incoming tandem and sends the exact envelope', async () => {
    const { fake, h, channel } = await supabaseJoined();
    try {
      await channel.sendSignal('tandem', data);
      expect(fake.channel.send).toHaveBeenCalledExactlyOnceWith({
        type: 'broadcast',
        event: 'signal',
        payload: { kind: 'tandem', data },
      });
      const receive = fake.callbacks.get('broadcast:signal');
      if (receive === undefined) throw new Error('Missing signal callback');
      receive({ payload: { kind: 'tandem', data } });
      expect(h.onSignal).toHaveBeenCalledExactlyOnceWith('tandem', data);
      expect(h.onSignal.mock.lastCall?.[1]).toBe(data);
    } finally {
      await channel.leave();
    }
  });
  it.each(['lobby', 'riding'])(
    'local forwards tandem once to self and another tab in %s',
    async (status) => {
      const { a, b } = localTabs();
      const room = await a.createRoom('real');
      const ah = handlers();
      const bh = handlers();
      const ac = await localJoin(a, room.code, me, ah);
      const bc = await localJoin(b, room.code, { ...me, userId: guest }, bh);
      try {
        if (status === 'riding') {
          await a.startRoom(room.code);
          await ac.sendStart();
        }
        await ac.sendSignal('tandem', data);
        expect(ah.onSignal).toHaveBeenCalledExactlyOnceWith('tandem', data);
        expect(bh.onSignal).toHaveBeenCalledExactlyOnceWith('tandem', data);
      } finally {
        await bc.leave();
        await ac.leave();
      }
    },
  );
});

interface TandemRoomState extends Omit<RoomStoreState, 'sendSignal' | 'onSignal'> {
  sendSignal(kind: SignalKind, data: unknown): Promise<boolean>;
  onSignal(listener: (kind: SignalKind, data: unknown) => void): () => void;
}
const hostId = host;
const room: Room = { code: 'ABC234', hostId, difficultyId: 'real', seed: 777, status: 'lobby' };
function roomStoreSetup(supported = true) {
  const sendSignal = vi
    .fn<(kind: SignalKind, data: unknown) => Promise<void>>()
    .mockResolvedValue(undefined);
  const channel: RoomChannel = {
    leave: vi.fn(async () => {}),
    sendStart: vi.fn(async () => {}),
    ...(supported ? { sendSignal } : {}),
  };
  const handlers: SignalHandlers[] = [];
  const transport = {
    signIn: vi.fn(async () => hostId),
    createRoom: vi.fn(async () => room),
    getRoom: vi.fn(async (code: string) => ({ ...room, code })),
    startRoom: vi.fn(async (): Promise<Room> => ({ ...room, status: 'riding' })),
    joinChannel: vi.fn<RoomTransport['joinChannel']>(async (_code, _me, h) => {
      handlers.push(h as SignalHandlers);
      return channel;
    }),
  } satisfies RoomTransport;
  const store = createRoomStore(transport, () => 1000) as StoreApi<TandemRoomState>;
  return { store, sendSignal, handlers };
}

describe('T31 room-store tandem routing', () => {
  it.each(['lobby', 'started'] as const)(
    'sends and receives the exact tandem kind/data in %s',
    async (status) => {
      const { store, sendSignal, handlers } = roomStoreSetup();
      await store.getState().create('Minh', 'real');
      try {
        if (status === 'started') await store.getState().start();
        const listener = vi.fn();
        const off = store.getState().onSignal(listener);
        expect(await store.getState().sendSignal('tandem', data)).toBe(true);
        expect(sendSignal).toHaveBeenCalledExactlyOnceWith('tandem', data);
        const h = handlers[0];
        if (h === undefined) throw new Error('Missing room handlers');
        h.onSignal('tandem', data);
        expect(listener).toHaveBeenCalledExactlyOnceWith('tandem', data);
        expect(listener.mock.lastCall?.[1]).toBe(data);
        off();
        h.onSignal('tandem', data);
        expect(listener).toHaveBeenCalledTimes(1);
      } finally {
        await store.getState().leave();
      }
    },
  );
});
