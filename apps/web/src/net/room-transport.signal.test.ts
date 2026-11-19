import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PresenceMember } from '@phuot/shared';
import {
  createLocalRoomTransport,
  RoomTransportError,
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
type SignalKind = 'chat' | 'photo' | 'pose';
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

describe('Supabase signal acceptance (§3.1)', () => {
  it.each(['chat', 'photo', 'pose'] as const)(
    'registers signal and forwards %s data by reference',
    async (kind) => {
      const { fake, h, channel } = await supabaseJoined();
      try {
        expect(fake.client.channel).toHaveBeenCalledExactlyOnceWith(`room:${row.code}`, {
          config: { presence: { key: host }, broadcast: { self: true } },
        });
        expect(fake.channel.on).toHaveBeenCalledWith(
          'broadcast',
          { event: 'signal' },
          expect.any(Function),
        );
        const receive = fake.callbacks.get('broadcast:signal');
        expect(receive).toBeTypeOf('function');
        receive?.({ payload: { kind, data } });
        expect(h.onSignal).toHaveBeenCalledExactlyOnceWith(kind, data);
        expect(h.onSignal.mock.lastCall?.[1]).toBe(data);
      } finally {
        await channel.leave();
      }
    },
  );

  it.each(
    [
      {},
      { data },
      { kind: 'chat' },
      { kind: 'ride', data },
      { kind: 'xyz', data },
      'chat',
      3,
      [],
      null,
    ].map((payload) => ({ payload })),
  )('ignores malformed signal envelope $payload', async ({ payload }) => {
    const { fake, h, channel } = await supabaseJoined();
    try {
      const receive = fake.callbacks.get('broadcast:signal');
      expect(receive).toBeTypeOf('function');
      expect(() => receive?.({ payload })).not.toThrow();
      expect(h.onSignal).not.toHaveBeenCalled();
    } finally {
      await channel.leave();
    }
  });

  it('sends the exact signal broadcast envelope', async () => {
    const { fake, channel } = await supabaseJoined();
    try {
      await channel.sendSignal('chat', data);
      expect(fake.channel.send).toHaveBeenCalledExactlyOnceWith({
        type: 'broadcast',
        event: 'signal',
        payload: { kind: 'chat', data },
      });
    } finally {
      await channel.leave();
    }
  });

  it.each(['error', 'timed out'])('rejects network error on send result %s', async (result) => {
    const { fake, channel } = await supabaseJoined();
    try {
      fake.channel.send.mockResolvedValueOnce(result);
      await expect(channel.sendSignal('chat', data)).rejects.toThrow(
        new RoomTransportError('network'),
      );
    } finally {
      await channel.leave();
    }
  });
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

describe('local signal acceptance (§3.1)', () => {
  it.each(['lobby', 'riding'])('delivers once to A (self), B and C in %s', async (status) => {
    const { a, b, c } = localTabs();
    const room = await a.createRoom('real');
    const ah = handlers();
    const bh = handlers();
    const ch = handlers();
    const ac = await localJoin(a, room.code, me, ah);
    const bc = await localJoin(b, room.code, { ...me, userId: guest }, bh);
    const cc = await localJoin(c, room.code, { ...me, userId: newcomer }, ch);
    try {
      if (status === 'riding') {
        await a.startRoom(room.code);
        await ac.sendStart();
      }
      expect((await a.getRoom(room.code))?.status).toBe(status);
      for (const kind of ['chat', 'photo', 'pose'] as const) {
        await ac.sendSignal(kind, data);
        for (const h of [ah, bh, ch]) {
          expect(h.onSignal).toHaveBeenCalledExactlyOnceWith(kind, data);
          h.onSignal.mockClear();
        }
      }
    } finally {
      await cc.leave();
      await bc.leave();
      await ac.leave();
    }
  });
});
