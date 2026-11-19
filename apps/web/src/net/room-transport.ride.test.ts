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
const snapshot = { userId: host, seq: 1, distM: 123, lateralM: -0.2, speedMps: 8, leanRad: 0.1 };
const row = { code: 'ABC234', host_id: host, difficulty_id: 'real', seed: 777, status: 'lobby' };

// Structural test-first contracts: exercise real implementations without requiring missing exports.
interface RideChannel extends RoomChannel {
  sendRide(value: typeof snapshot): Promise<void>;
}
interface RideHandlers extends RoomHandlers {
  onRide(payload: unknown): void;
}
interface RideTransport extends Omit<RoomTransport, 'joinChannel'> {
  joinChannel(
    code: string,
    member: PresenceMember,
    handlers: RideHandlers,
    hostId: string,
    options?: { rejoin?: boolean },
  ): Promise<RideChannel>;
}
const handlers = () => ({
  onMembers: vi.fn<RoomHandlers['onMembers']>(),
  onStart: vi.fn<RoomHandlers['onStart']>(),
  onRide: vi.fn<RideHandlers['onRide']>(),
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
  const transport = createSupabaseRoomTransport(fake.client) as RideTransport;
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

describe('Supabase ride and rejoin acceptance (§3.1)', () => {
  it('registers ride broadcast and forwards message.payload unchanged, including invalid payloads', async () => {
    const { fake, h, channel } = await supabaseJoined();
    expect(fake.client.channel).toHaveBeenCalledExactlyOnceWith(`room:${row.code}`, {
      config: { presence: { key: host }, broadcast: { self: true } },
    });
    expect(fake.channel.on).toHaveBeenCalledWith(
      'broadcast',
      { event: 'ride' },
      expect.any(Function),
    );
    const receive = fake.callbacks.get('broadcast:ride');
    expect(receive).toBeTypeOf('function');
    for (const payload of [snapshot, 'malformed', null]) {
      receive?.({ type: 'broadcast', event: 'ride', payload });
      expect(h.onRide).toHaveBeenLastCalledWith(payload);
      expect(h.onRide.mock.lastCall?.[0]).toBe(payload);
    }
    expect(h.onRide).toHaveBeenCalledTimes(3);
    await channel.leave();
  });

  it('sends ride with the exact broadcast envelope and snapshot', async () => {
    const { fake, channel } = await supabaseJoined();
    await channel.sendRide(snapshot);
    expect(fake.channel.send).toHaveBeenCalledExactlyOnceWith({
      type: 'broadcast',
      event: 'ride',
      payload: snapshot,
    });
    expect(fake.channel.send.mock.calls[0]?.[0].payload).toBe(snapshot);
    await channel.leave();
  });

  it.each(['error', 'timed out'])(
    'throws RoomTransportError(network) when ride send returns %s',
    async (result) => {
      const { fake, channel } = await supabaseJoined();
      fake.channel.send.mockResolvedValueOnce(result);
      await expect(channel.sendRide(snapshot)).rejects.toThrow(new RoomTransportError('network'));
      expect(fake.channel.send).toHaveBeenCalledExactlyOnceWith({
        type: 'broadcast',
        event: 'ride',
        payload: snapshot,
      });
      await channel.leave();
    },
  );

  it('allows rejoin into a riding room and tracks the member', async () => {
    const fake = fakeSupabase();
    fake.client.rpc.mockResolvedValueOnce({ data: { ...row, status: 'riding' }, error: null });
    const transport = createSupabaseRoomTransport(fake.client) as RideTransport;
    const joining = transport.joinChannel(row.code, me, handlers(), host, { rejoin: true });
    fake.ready();
    const channel = await joining;
    expect(fake.client.rpc).toHaveBeenCalledExactlyOnceWith('get_room', { p_code: row.code });
    expect(fake.channel.track).toHaveBeenCalledExactlyOnceWith(me);
    await channel.leave();
  });

  it.each([undefined, { rejoin: false }])(
    'still rejects riding rooms without rejoin: %j',
    async (options) => {
      const fake = fakeSupabase();
      fake.client.rpc.mockResolvedValueOnce({ data: { ...row, status: 'riding' }, error: null });
      const transport = createSupabaseRoomTransport(fake.client) as RideTransport;
      const joining =
        options === undefined
          ? transport.joinChannel(row.code, me, handlers(), host)
          : transport.joinChannel(row.code, me, handlers(), host, options);
      const rejected = expect(joining).rejects.toThrow(new RoomTransportError('started'));
      fake.ready();
      await rejected;
      expect(fake.channel.track).not.toHaveBeenCalled();
      expect(fake.client.removeChannel).toHaveBeenCalledExactlyOnceWith(fake.channel);
    },
  );

  it('rejects rejoin into a lobby with RoomTransportError(notStarted), before track', async () => {
    const fake = fakeSupabase();
    const transport = createSupabaseRoomTransport(fake.client) as RideTransport;
    const joining = transport.joinChannel(row.code, me, handlers(), host, { rejoin: true });
    // notStarted is deliberately not a RoomError yet; assert the real error class and code.
    const rejected = expect(joining).rejects.toMatchObject({
      name: 'RoomTransportError',
      code: 'notStarted',
    });
    fake.ready();
    await rejected;
    expect(fake.channel.track).not.toHaveBeenCalled();
    expect(fake.client.removeChannel).toHaveBeenCalledExactlyOnceWith(fake.channel);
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
    return createLocalRoomTransport(deps) as RideTransport;
  };
  return { a: make(host), b: make(guest), c: make(newcomer) };
}
async function localJoin(
  transport: RideTransport,
  code: string,
  member: PresenceMember,
  h: RideHandlers,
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

describe('local ride and rejoin acceptance (§3.1)', () => {
  it('admits a new tab after start and broadcasts a valid snapshot to B, C and sender A', async () => {
    const { a, b, c } = localTabs();
    const ah = handlers();
    const bh = handlers();
    const ch = handlers();
    const room = await a.createRoom('real');
    expect(await b.signIn()).toBe(guest);
    expect(await c.signIn()).toBe(newcomer);
    const ac = await localJoin(a, room.code, me, ah);
    const bc = await localJoin(b, room.code, { ...me, userId: guest, nickname: 'Lan' }, bh);
    expect((await a.startRoom(room.code)).status).toBe('riding');
    await ac.sendStart();
    const cc = await localJoin(c, room.code, { ...me, userId: newcomer, nickname: 'Hoa' }, ch, {
      rejoin: true,
    });
    try {
      expect(await c.getRoom(room.code)).toMatchObject({ status: 'riding' });
      expect(ch.onMembers.mock.lastCall?.[0].map((member) => member.userId)).toEqual([
        host,
        guest,
        newcomer,
      ]);
      // Existing local message schema filters envelopes: use a valid snapshot, per task option.
      await ac.sendRide(snapshot);
      for (const h of [ah, bh, ch]) {
        expect(h.onRide).toHaveBeenCalledExactlyOnceWith(snapshot);
      }
    } finally {
      await cc.leave();
      await bc.leave();
      await ac.leave();
    }
  });

  it('delivers a valid snapshot across two tabs and self even before testing rejoin', async () => {
    const { a, b } = localTabs();
    const ah = handlers();
    const bh = handlers();
    const room = await a.createRoom('real');
    const ac = await localJoin(a, room.code, me, ah);
    const bc = await localJoin(b, room.code, { ...me, userId: guest }, bh);
    try {
      await a.startRoom(room.code);
      await ac.sendStart();
      await ac.sendRide(snapshot);
      expect(ah.onRide).toHaveBeenCalledExactlyOnceWith(snapshot);
      expect(bh.onRide).toHaveBeenCalledExactlyOnceWith(snapshot);
    } finally {
      await bc.leave();
      await ac.leave();
    }
  });
});
