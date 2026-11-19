import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LobbyMember, PresenceMember } from '@phuot/shared';
import {
  createLocalRoomTransport,
  RoomTransportError,
  withTimeout,
  type LocalBroadcastChannel,
  type LocalRoomDeps,
} from './room-transport';
import {
  createSupabaseRoomTransport,
  mapRoomRow,
  mapServerError,
  type SupabaseRoomChannel,
  type SupabaseRoomClient,
} from '../lib/supabase';

const host = '00000000-0000-4000-8000-000000000001';
const guest = '00000000-0000-4000-8000-000000000002';
const me: PresenceMember = { userId: host, nickname: 'Chủ phòng', joinedAt: 0 };
const row = {
  code: 'ABCDEF',
  host_id: host,
  difficulty_id: 'phuot',
  seed: 42,
  status: 'lobby',
  created_at: '2026-01-01',
  started_at: null,
};
const handlers = () => ({ onMembers: vi.fn<(members: LobbyMember[]) => void>(), onStart: vi.fn() });
function fakeSupabase() {
  let sync = () => {};
  let start = () => {};
  let status = (_status: string) => {
    void _status;
  };
  let state: Record<string, readonly unknown[]> = {};
  const channel: SupabaseRoomChannel = {
    on: vi.fn((type, _, callback) => {
      if (type === 'presence') sync = callback;
      else start = callback;
      return channel;
    }),
    subscribe: vi.fn((callback) => {
      status = callback;
      return channel;
    }),
    presenceState: () => state,
    track: vi.fn(async () => 'ok'),
    untrack: vi.fn(async () => 'ok'),
    send: vi.fn(async () => {
      start();
      return 'ok';
    }),
  };
  const client = {
    auth: {
      getSession: vi.fn(
        async (): Promise<{
          data: { session: { user: { id: string } } | null };
          error: unknown;
        }> => ({ data: { session: { user: { id: host } } }, error: null }),
      ),
      signInAnonymously: vi.fn(async () => ({ data: { user: { id: guest } }, error: null })),
    },
    rpc: vi.fn(
      async (
        _name: string,
        _params: Record<string, string>,
      ): Promise<{ data: unknown; error: { message: string } | null }> => {
        void _name;
        void _params;
        return { data: row, error: null };
      },
    ),
    channel: vi.fn(() => channel),
    removeChannel: vi.fn(async () => 'ok'),
  } satisfies SupabaseRoomClient;
  return {
    client,
    channel,
    sync: () => sync(),
    status: (s: string) => status(s),
    state: (s: typeof state) => {
      state = s;
    },
  };
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('mapping and deadlines', () => {
  it('maps rows and rejects malformed rows', () => {
    expect(mapRoomRow(row)).toEqual({
      code: row.code,
      hostId: host,
      difficultyId: 'phuot',
      seed: 42,
      status: 'lobby',
    });
    for (const bad of [
      null,
      {},
      { ...row, host_id: undefined },
      { ...row, seed: -1 },
      { ...row, seed: 2147483648 },
      { ...row, seed: 0.5 },
    ]) {
      expect(() => mapRoomRow(bad)).toThrow(new RoomTransportError('network'));
    }
  });
  it.each([
    ['rate_limited', 'rateLimited'],
    ['room_not_found', 'notFound'],
    ['not_host', 'notHost'],
    ['invalid_code', 'invalidCode'],
    ['not_authenticated', 'auth'],
    ['invalid_difficulty', 'network'],
    ['unknown', 'network'],
  ])('maps %s to %s', (message, code) => expect(mapServerError({ message })).toBe(code));
  it('times out after 10 seconds', async () => {
    const result = expect(withTimeout(new Promise<never>(() => {}))).rejects.toMatchObject({
      code: 'network',
    });
    await vi.advanceTimersByTimeAsync(10000);
    await result;
    expect(vi.getTimerCount()).toBe(0);
  });
});
describe('Supabase transport', () => {
  it('uses existing session, otherwise signs in anonymously', async () => {
    const f = fakeSupabase();
    const t = createSupabaseRoomTransport(f.client);
    expect(await t.signIn()).toBe(host);
    expect(f.client.auth.signInAnonymously).not.toHaveBeenCalled();
    f.client.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    expect(await t.signIn()).toBe(guest);
    f.client.auth.getSession.mockResolvedValue({
      data: { session: null },
      error: new Error('bad'),
    });
    await expect(t.signIn()).rejects.toMatchObject({ code: 'auth' });
  });
  it('uses the RPC contract and preserves null', async () => {
    const f = fakeSupabase();
    const t = createSupabaseRoomTransport(f.client);
    await t.createRoom('phuot');
    expect(f.client.rpc).toHaveBeenLastCalledWith('create_room', { p_difficulty: 'phuot' });
    await t.startRoom('ABCDEF');
    expect(f.client.rpc).toHaveBeenLastCalledWith('start_room', { p_code: 'ABCDEF' });
    f.client.rpc.mockResolvedValue({ data: null, error: null });
    expect(await t.getRoom('ABCDEF')).toBeNull();
    // PostgREST serializes a NULL composite return as an object whose fields are all null.
    const nullRow = { code: null, host_id: null, difficulty_id: null, seed: null, status: null };
    f.client.rpc.mockResolvedValue({ data: nullRow, error: null });
    expect(await t.getRoom('ABCDEF')).toBeNull();
    f.client.rpc.mockResolvedValue({ data: { ...nullRow, code: 'ABCDEF' }, error: null });
    await expect(t.getRoom('ABCDEF')).rejects.toMatchObject({ code: 'network' });
    f.client.rpc.mockResolvedValue({ data: null, error: { message: 'not_host' } });
    await expect(t.startRoom('ABCDEF')).rejects.toMatchObject({ code: 'notHost' });
  });
  it('waits for subscribed and first sync, tracks, receives start and leaves idempotently', async () => {
    const f = fakeSupabase();
    const h = handlers();
    const joining = createSupabaseRoomTransport(f.client).joinChannel('ABCDEF', me, h, host);
    f.sync();
    expect(f.channel.track).not.toHaveBeenCalled();
    f.status('SUBSCRIBED');
    expect(f.channel.track).not.toHaveBeenCalled();
    f.sync();
    const joined = await joining;
    expect(f.channel.track).toHaveBeenCalledWith(me);
    expect(f.client.channel).toHaveBeenCalledWith('room:ABCDEF', {
      config: { presence: { key: host }, broadcast: { self: true } },
    });
    await joined.sendStart();
    expect(h.onStart).toHaveBeenCalledOnce();
    f.state({ host: [me] });
    f.sync();
    expect(h.onMembers).toHaveBeenLastCalledWith([{ ...me, isHost: true }]);
    await joined.leave();
    await joined.leave();
    expect(f.channel.untrack).toHaveBeenCalledOnce();
    expect(f.client.removeChannel).toHaveBeenCalledOnce();
  });
  it('rejects full rooms without tracking', async () => {
    const f = fakeSupabase();
    f.state({
      peers: Array.from({ length: 10 }, (_, i) => ({
        ...me,
        userId: `00000000-0000-4000-8000-${String(i + 10).padStart(12, '0')}`,
      })),
    });
    const joining = createSupabaseRoomTransport(f.client).joinChannel(
      'ABCDEF',
      me,
      handlers(),
      host,
    );
    const rejected = expect(joining).rejects.toMatchObject({ code: 'full' });
    f.status('SUBSCRIBED');
    f.sync();
    await rejected;
    expect(f.channel.track).not.toHaveBeenCalled();
    expect(f.client.removeChannel).toHaveBeenCalledOnce();
  });
  it.each(['CHANNEL_ERROR', 'TIMED_OUT'])('cleans up on %s', async (status) => {
    const f = fakeSupabase();
    const joining = createSupabaseRoomTransport(f.client).joinChannel(
      'ABCDEF',
      me,
      handlers(),
      host,
    );
    const rejected = expect(joining).rejects.toMatchObject({ code: 'network' });
    f.status(status);
    await rejected;
    expect(f.client.removeChannel).toHaveBeenCalledOnce();
    expect(f.channel.track).not.toHaveBeenCalled();
  });
  it('cleans up a timed out join and ignores late sync', async () => {
    const f = fakeSupabase();
    const joining = createSupabaseRoomTransport(f.client).joinChannel(
      'ABCDEF',
      me,
      handlers(),
      host,
    );
    const rejected = expect(joining).rejects.toMatchObject({ code: 'network' });
    await vi.advanceTimersByTimeAsync(10000);
    await rejected;
    f.status('SUBSCRIBED');
    f.sync();
    expect(f.channel.track).not.toHaveBeenCalled();
    expect(f.client.removeChannel).toHaveBeenCalledOnce();
  });
});

function localTabs() {
  const rooms = new Map<string, string>();
  const channels = new Map<string, Set<LocalBroadcastChannel>>();
  let counter = 0;
  const make = (id: string) => {
    const session = new Map<string, string>();
    const intervals: ReturnType<typeof setInterval>[] = [];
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
        const ch: LocalBroadcastChannel = {
          onmessage: null,
          postMessage: (data) => {
            for (const peer of [...peers]) if (peer !== ch) peer.onmessage?.({ data });
          },
          close: () => {
            peers.delete(ch);
          },
        };
        peers.add(ch);
        return ch;
      },
      now: Date.now,
      randomUUID: () => id,
      randomBytes: (n) => new Uint8Array(n).fill(++counter),
      setInterval: (cb, ms) => {
        const timer = setInterval(cb, ms);
        intervals.push(timer);
        return timer;
      },
      clearInterval,
    };
    return {
      transport: createLocalRoomTransport(deps),
      deps,
      session,
      crash: () => intervals.forEach(clearInterval),
    };
  };
  return { a: make(host), b: make(guest), rooms, channels };
}
async function localJoin(
  t: ReturnType<typeof createLocalRoomTransport>,
  code: string,
  member: PresenceMember,
  h: ReturnType<typeof handlers>,
) {
  const joining = t.joinChannel(code, member, h, host);
  await vi.advanceTimersByTimeAsync(300);
  return joining;
}
describe('local transport', () => {
  it('shares rooms, presence, host authority, broadcasts and expiry across tabs', async () => {
    const { a, b } = localTabs();
    const ah = handlers();
    const bh = handlers();
    const room = await a.transport.createRoom('phuot');
    expect(await b.transport.getRoom(room.code)).toEqual(room);
    const ac = await localJoin(a.transport, room.code, me, ah);
    const bc = await localJoin(
      b.transport,
      room.code,
      { ...me, userId: guest, nickname: 'Bạn', joinedAt: 1 },
      bh,
    );
    for (const h of [ah, bh])
      expect(h.onMembers.mock.lastCall?.[0].map((m) => m.userId)).toEqual([host, guest]);
    await expect(b.transport.startRoom(room.code)).rejects.toMatchObject({ code: 'notHost' });
    const started = await a.transport.startRoom(room.code);
    expect(started.status).toBe('riding');
    expect(await a.transport.startRoom(room.code)).toEqual(started);
    await ac.sendStart();
    expect(ah.onStart).toHaveBeenCalledOnce();
    expect(bh.onStart).toHaveBeenCalledOnce();
    b.crash();
    await vi.advanceTimersByTimeAsync(5000);
    expect(ah.onMembers.mock.lastCall?.[0].map((m) => m.userId)).toEqual([host]);
    await bc.leave();
    await bc.leave();
    await ac.leave();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(86400001);
    expect(await a.transport.getRoom(room.code)).toBeNull();
  });
  it('persists each tab identity in session storage', async () => {
    const { a, b } = localTabs();
    expect(await a.transport.signIn()).toBe(host);
    expect(await b.transport.signIn()).toBe(guest);
    expect(a.session.get('phuot-chibi:local-user')).toBe(host);
    expect(await createLocalRoomTransport(a.deps).signIn()).toBe(host);
  });
  it('limits room creation to five per hour and tolerates damaged storage', async () => {
    const { a, rooms } = localTabs();
    rooms.set('phuot-chibi:local-rooms', '{broken');
    expect(await a.transport.getRoom('ABCDEF')).toBeNull();
    for (let i = 0; i < 5; i++) await a.transport.createRoom('relaxed');
    await expect(a.transport.createRoom('relaxed')).rejects.toMatchObject({ code: 'rateLimited' });
    await vi.advanceTimersByTimeAsync(3600001);
    await expect(a.transport.createRoom('real')).resolves.toMatchObject({ difficultyId: 'real' });
    rooms.set('phuot-chibi:local-rooms', '[{"code":"bad"}]');
    expect(await a.transport.getRoom('ABCDEF')).toBeNull();
  });
  it('ignores malformed messages, removes bye peers and rejects started/missing rooms', async () => {
    const { a, b, channels } = localTabs();
    const h = handlers();
    const room = await a.transport.createRoom('phuot');
    const ac = await localJoin(a.transport, room.code, me, h);
    const bc = await localJoin(b.transport, room.code, { ...me, userId: guest }, handlers());
    for (const ch of channels.get(`phuot-chibi:room:${room.code}`) ?? [])
      ch.onmessage?.({ data: { type: 'start' } });
    expect(h.onStart).not.toHaveBeenCalled();
    await bc.leave();
    expect(h.onMembers.mock.lastCall?.[0]).toHaveLength(1);
    await a.transport.startRoom(room.code);
    const started = expect(
      b.transport.joinChannel(room.code, { ...me, userId: guest }, handlers(), host),
    ).rejects.toMatchObject({ code: 'started' });
    await vi.advanceTimersByTimeAsync(300);
    await started;
    const missing = expect(
      b.transport.joinChannel('ZZZZZZ', me, handlers(), host),
    ).rejects.toMatchObject({ code: 'notFound' });
    await vi.advanceTimersByTimeAsync(300);
    await missing;
    await ac.leave();
  });
});

describe('additional failure paths', () => {
  it('rejects auth failures and network deadlines', async () => {
    const f = fakeSupabase();
    const t = createSupabaseRoomTransport(f.client);
    f.client.auth.getSession.mockRejectedValueOnce(new Error('offline'));
    await expect(t.signIn()).rejects.toMatchObject({ code: 'auth' });
    f.client.auth.getSession.mockImplementationOnce(() => new Promise(() => {}));
    const deadline = expect(t.signIn()).rejects.toMatchObject({ code: 'network' });
    await vi.advanceTimersByTimeAsync(10000);
    await deadline;
    f.client.rpc.mockImplementationOnce(() => new Promise(() => {}));
    const rpcDeadline = expect(t.getRoom('ABCDEF')).rejects.toMatchObject({ code: 'network' });
    await vi.advanceTimersByTimeAsync(10000);
    await rpcDeadline;
  });
  it.each([
    [null, 'notFound'],
    [{ ...row, status: 'riding' }, 'started'],
  ])('rejects unavailable rooms before tracking', async (data, code) => {
    const f = fakeSupabase();
    f.client.rpc.mockResolvedValue({ data, error: null });
    const joining = createSupabaseRoomTransport(f.client).joinChannel(
      'ABCDEF',
      me,
      handlers(),
      host,
    );
    const result = expect(joining).rejects.toMatchObject({ code });
    f.status('SUBSCRIBED');
    f.sync();
    await result;
    expect(f.channel.track).not.toHaveBeenCalled();
    expect(f.client.removeChannel).toHaveBeenCalledOnce();
  });
  it('handles channel errors while fetching the room after sync', async () => {
    const f = fakeSupabase();
    f.client.rpc.mockImplementation(() => new Promise(() => {}));
    const joining = createSupabaseRoomTransport(f.client).joinChannel(
      'ABCDEF',
      me,
      handlers(),
      host,
    );
    const result = expect(joining).rejects.toMatchObject({ code: 'network' });
    f.status('SUBSCRIBED');
    f.sync();
    await Promise.resolve();
    f.status('CHANNEL_ERROR');
    await result;
    expect(f.channel.track).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10000);
  });
  it('rejects a full local room and retries colliding codes', async () => {
    const { a, b, channels } = localTabs();
    const room = await a.transport.createRoom('phuot');
    const original = a.deps.randomBytes;
    let first = true;
    a.deps.randomBytes = (n) => {
      if (first) {
        first = false;
        return new Uint8Array(n).fill(1);
      }
      return original(n);
    };
    expect((await a.transport.createRoom('phuot')).code).not.toBe(room.code);
    const joining = b.transport.joinChannel(room.code, { ...me, userId: guest }, handlers(), host);
    const result = expect(joining).rejects.toMatchObject({ code: 'full' });
    for (const ch of channels.get(`phuot-chibi:room:${room.code}`) ?? []) {
      for (let i = 0; i < 10; i++)
        ch.onmessage?.({
          data: {
            ...me,
            type: 'beat',
            userId: `00000000-0000-4000-8000-${String(i + 10).padStart(12, '0')}`,
          },
        });
    }
    await vi.advanceTimersByTimeAsync(300);
    await result;
    expect(channels.get(`phuot-chibi:room:${room.code}`)?.size).toBe(0);
    await expect(b.transport.getRoom('invalid')).rejects.toMatchObject({ code: 'invalidCode' });
    await expect(b.transport.startRoom('ZZZZZZ')).rejects.toMatchObject({ code: 'notFound' });
  });
});

// Reconnection must restore both presence and server-authorized departure.
describe('Supabase reconnect recovery', () => {
  it.each(['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'])(
    'tracks me again and reconciles once after %s',
    async (status) => {
      const f = fakeSupabase();
      const h = handlers();
      const joining = createSupabaseRoomTransport(f.client).joinChannel('ABCDEF', me, h, host);
      f.status('SUBSCRIBED');
      f.sync();
      const channel = await joining;
      expect(f.channel.track).toHaveBeenCalledTimes(1);
      expect(h.onStart).not.toHaveBeenCalled();
      f.status(status);
      f.status('SUBSCRIBED');
      await vi.advanceTimersByTimeAsync(0);
      expect(f.channel.track).toHaveBeenCalledTimes(2);
      expect(f.channel.track).toHaveBeenLastCalledWith(me);
      expect(h.onStart).toHaveBeenCalledTimes(1);
      await channel.leave();
      f.status('SUBSCRIBED');
      expect(f.channel.track).toHaveBeenCalledTimes(2);
    },
  );

  it.each(['reject', 'throw', 'error', 'timeout'])(
    'still reconciles when reconnect track fails: %s',
    async (failure) => {
      const f = fakeSupabase();
      const h = handlers();
      const joining = createSupabaseRoomTransport(f.client).joinChannel('ABCDEF', me, h, host);
      f.status('SUBSCRIBED');
      f.sync();
      const channel = await joining;
      vi.mocked(f.channel.track).mockImplementationOnce(() => {
        if (failure === 'throw') throw new Error('offline');
        if (failure === 'reject') return Promise.reject(new Error('offline'));
        if (failure === 'timeout') return new Promise<string>(() => {});
        return Promise.resolve('error');
      });
      f.status('CHANNEL_ERROR');
      expect(() => f.status('SUBSCRIBED')).not.toThrow();
      await vi.advanceTimersByTimeAsync(10000);
      expect(h.onStart).toHaveBeenCalledTimes(1);
      await channel.leave();
      expect(vi.getTimerCount()).toBe(0);
    },
  );
});
