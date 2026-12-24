import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PresenceMember } from '@phuot/shared';
import {
  createLocalRoomTransport,
  isRoomSignal,
  type LocalBroadcastChannel,
  type RoomHandlers,
  type SignalKind,
} from './room-transport';
import {
  createSupabaseRoomTransport,
  type SupabaseRoomChannel,
  type SupabaseRoomClient,
} from '../lib/supabase';

const host = '00000000-0000-4000-8000-000000000001';
const guest = '00000000-0000-4000-8000-000000000002';
const me: PresenceMember = { userId: host, nickname: 'Minh', joinedAt: 0 };
const data = { arbitrary: ['transport does not validate data'] };
// Ép kiểu để test vẫn qua typecheck trước khi SignalKind có 'duo'.
const duo = 'duo' as SignalKind;
const handlers = () => ({
  onMembers: vi.fn<RoomHandlers['onMembers']>(),
  onStart: vi.fn<RoomHandlers['onStart']>(),
  onSignal: vi.fn<NonNullable<RoomHandlers['onSignal']>>(),
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('duo signal envelope', () => {
  it('accepts duo with opaque data', () => {
    for (const value of [data, null, undefined, 0, 'duo']) {
      expect(isRoomSignal({ kind: 'duo', data: value })).toBe(true);
    }
  });

  it('rejects duo when data is absent or inherited, and lookalike kinds', () => {
    expect(isRoomSignal({ kind: 'duo' })).toBe(false);
    const inherited: unknown = Object.assign(Object.create({ data }), { kind: 'duo' });
    expect(isRoomSignal(inherited)).toBe(false);
    for (const kind of ['Duo', 'duo ', 'duos', ['duo']]) {
      expect(isRoomSignal({ kind, data })).toBe(false);
    }
  });

  it.each(['chat', 'photo', 'pose', 'tandem', 'horn'])('still accepts %s', (kind) => {
    expect(isRoomSignal({ kind, data })).toBe(true);
  });
});

describe('duo signal transports', () => {
  it('Supabase sends the exact envelope and forwards incoming duo', async () => {
    const callbacks = new Map<string, (message?: unknown) => void>();
    let status: (value: string) => void = () => {};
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
    const row = { code: 'ABC234', host_id: host, difficulty_id: 'real', seed: 7, status: 'lobby' };
    const client = {
      auth: {
        getSession: vi.fn(async () => ({
          data: { session: { user: { id: host } } },
          error: null,
        })),
        signInAnonymously: vi.fn(async () => ({ data: { user: { id: host } }, error: null })),
      },
      rpc: vi.fn(async (): Promise<{ data: unknown; error: null }> => ({ data: row, error: null })),
      channel: vi.fn(() => channel),
      removeChannel: vi.fn(async () => 'ok'),
    } satisfies SupabaseRoomClient;
    const h = handlers();
    const joining = createSupabaseRoomTransport(client).joinChannel(row.code, me, h, host);
    status('SUBSCRIBED');
    callbacks.get('presence:sync')?.();
    const joined = await joining;
    try {
      if (!joined.sendSignal) throw new Error('Missing sendSignal');
      await joined.sendSignal(duo, data);
      expect(channel.send).toHaveBeenCalledExactlyOnceWith({
        type: 'broadcast',
        event: 'signal',
        payload: { kind: 'duo', data },
      });
      const receive = callbacks.get('broadcast:signal');
      if (!receive) throw new Error('Missing signal callback');
      receive({ payload: { kind: 'duo' } });
      expect(h.onSignal).not.toHaveBeenCalled();
      receive({ payload: { kind: 'duo', data } });
      expect(h.onSignal).toHaveBeenCalledExactlyOnceWith('duo', data);
    } finally {
      await joined.leave();
    }
  });

  it('local delivers duo once to the sender and once to another tab', async () => {
    const storage = new Map<string, string>();
    const peers = new Set<LocalBroadcastChannel>();
    const tab = (id: string) =>
      createLocalRoomTransport({
        storage: {
          getItem: (key) => storage.get(key) ?? null,
          setItem: (key, value) => {
            storage.set(key, value);
          },
        },
        createChannel: () => {
          const channel: LocalBroadcastChannel = {
            onmessage: null,
            // BroadcastChannel thật không phát lại cho chính người gửi.
            postMessage: (message) => {
              for (const peer of [...peers]) {
                if (peer !== channel) peer.onmessage?.({ data: structuredClone(message) });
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
        randomBytes: (n) => new Uint8Array(n).fill(1),
        setInterval: (callback, ms) => setInterval(callback, ms),
        clearInterval: (timer) => clearInterval(timer),
      });
    const a = tab(host);
    const b = tab(guest);
    const room = await a.createRoom('real');
    const ah = handlers();
    const bh = handlers();
    const joiningA = a.joinChannel(room.code, me, ah, host);
    await vi.advanceTimersByTimeAsync(300);
    const ac = await joiningA;
    const joiningB = b.joinChannel(room.code, { ...me, userId: guest }, bh, host);
    await vi.advanceTimersByTimeAsync(300);
    const bc = await joiningB;
    try {
      if (!ac.sendSignal) throw new Error('Missing sendSignal');
      await ac.sendSignal(duo, data);
      expect(ah.onSignal).toHaveBeenCalledExactlyOnceWith('duo', data);
      expect(bh.onSignal).toHaveBeenCalledExactlyOnceWith('duo', data);
    } finally {
      await bc.leave();
      await ac.leave();
    }
  });
});
