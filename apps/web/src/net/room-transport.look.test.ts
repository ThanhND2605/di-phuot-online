import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterLook, LobbyMember, PresenceMember } from '@phuot/shared';
import {
  createLocalRoomTransport,
  RoomTransportError,
  type LocalBroadcastChannel,
  type LocalRoomDeps,
} from './room-transport';
import {
  createSupabaseRoomTransport,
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

const look: CharacterLook = {
  gender: 'female',
  hairId: 'twin-buns',
  helmetId: 'half',
  shirtColor: 'pink',
  pantsColor: 'sky',
  helmetColor: 'lemon',
};
const changed: CharacterLook = { ...look, shirtColor: 'mint' };
async function supabaseJoined() {
  const f = fakeSupabase();
  const joining = createSupabaseRoomTransport(f.client).joinChannel(
    row.code,
    { ...me, look },
    handlers(),
    host,
  );
  f.status('SUBSCRIBED');
  f.sync();
  const channel = await joining;
  vi.mocked(f.channel.track).mockClear();
  return { f, channel };
}
describe('Presence look transport acceptance', () => {
  it('Supabase tracks the complete updated member once', async () => {
    const { f, channel } = await supabaseJoined();
    try {
      const updateMe = channel.updateMe;
      if (updateMe === undefined) throw new Error('Missing updateMe');
      await updateMe({ ...me, look: changed });
      expect(f.channel.track).toHaveBeenCalledExactlyOnceWith({ ...me, look: changed });
    } finally {
      await channel.leave();
    }
  });
  it.each([
    { name: 'different identity', patch: { userId: guest } },
    { name: 'invalid joinedAt', patch: { joinedAt: -1 } },
  ])('Supabase rejects $name with RoomTransportError before tracking', async ({ patch }) => {
    const { f, channel } = await supabaseJoined();
    try {
      const updateMe = channel.updateMe;
      if (updateMe === undefined) throw new Error('Missing updateMe');
      const updating = updateMe({ ...me, look: changed, ...patch });
      await expect(updating).rejects.toBeInstanceOf(RoomTransportError);
      await expect(updating).rejects.toMatchObject({ code: 'network', message: 'network' });
      expect(f.channel.track).toHaveBeenCalledTimes(0);
    } finally {
      await channel.leave();
    }
  });
  it('local tab B sees A change look while joinedAt and host authority remain stable', async () => {
    const { a, b } = localTabs();
    const ah = handlers();
    const bh = handlers();
    const room = await a.transport.createRoom('phuot');
    const ac = await localJoin(a.transport, room.code, { ...me, look }, ah);
    const bc = await localJoin(
      b.transport,
      room.code,
      { ...me, userId: guest, nickname: 'Bạn', joinedAt: 1 },
      bh,
    );
    try {
      const before = bh.onMembers.mock.lastCall;
      if (before === undefined) throw new Error('Missing initial members');
      expect(before[0].find((member) => member.userId === host)).toEqual({
        ...me,
        look,
        isHost: true,
      });
      bh.onMembers.mockClear();
      const updateMe = ac.updateMe;
      if (updateMe === undefined) throw new Error('Missing updateMe');
      await updateMe({ ...me, look: changed });
      const after = bh.onMembers.mock.lastCall;
      if (after === undefined) throw new Error('Missing updated members');
      expect(after[0].find((member) => member.userId === host)).toEqual({
        ...me,
        look: changed,
        isHost: true,
      });
    } finally {
      await bc.leave();
      await ac.leave();
    }
  });
});
