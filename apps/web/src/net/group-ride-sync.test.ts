import { describe, expect, it, vi } from 'vitest';
import type { StoreApi } from 'zustand/vanilla';
import { predictDistM, SYNC_INTERP_DELAY_MS } from '@phuot/shared';
import type { LobbyMember, RideMotion, RideSnapshot, RideState } from '@phuot/shared';
import { GroupRideSync } from './group-ride-sync';
import type { RoomStoreState } from './room-store';

const self = '00000000-0000-4000-8000-000000000001';
const lan = '00000000-0000-4000-8000-000000000002';
const hoa = '00000000-0000-4000-8000-000000000003';
const stranger = '00000000-0000-4000-8000-000000000004';
const me: LobbyMember = { userId: self, nickname: 'Minh', joinedAt: 0, isHost: true };
const friend: LobbyMember = { userId: lan, nickname: 'Lan', joinedAt: 1, isHost: false };
const other: LobbyMember = { userId: hoa, nickname: 'Hoa', joinedAt: 2, isHost: false };
const motion: RideMotion = { distM: 100, lateralM: -0.5, speedMps: 10, leanRad: 0.25 };
const ride = (overrides: Partial<RideState> = {}): RideState => ({ ...motion, ...overrides });
const packet = (overrides: Partial<RideSnapshot> = {}): RideSnapshot => ({
  userId: lan,
  seq: 0,
  ...motion,
  ...overrides,
});

function setup(status: RoomStoreState['status'] = 'started') {
  let now = 1000;
  const rideListeners = new Set<(payload: unknown) => void>();
  const subscribers = new Set<Parameters<StoreApi<RoomStoreState>['subscribe']>[0]>();
  const unsubscribeRide = vi.fn(() => rideListeners.clear());
  const sendRide = vi.fn<RoomStoreState['sendRide']>().mockResolvedValue(true);
  const onRide = vi.fn<RoomStoreState['onRide']>((listener) => {
    rideListeners.add(listener);
    return unsubscribeRide;
  });
  let state: RoomStoreState = {
    status,
    userId: self,
    room: undefined,
    members: [me, friend],
    hostLeft: false,
    error: undefined,
    create: vi.fn<RoomStoreState['create']>(),
    join: vi.fn<RoomStoreState['join']>(),
    rejoin: vi.fn<RoomStoreState['rejoin']>(),
    start: vi.fn<RoomStoreState['start']>(),
    leave: vi.fn<RoomStoreState['leave']>(),
    sendRide,
    onRide,
  };
  const store = {
    getState: vi.fn(() => state),
    subscribe: vi.fn<StoreApi<RoomStoreState>['subscribe']>((listener) => {
      subscribers.add(listener);
      return () => {
        subscribers.delete(listener);
      };
    }),
  } satisfies Pick<StoreApi<RoomStoreState>, 'getState' | 'subscribe'>;
  const sync = new GroupRideSync(store, self, () => now);
  return {
    sync,
    onRide,
    sendRide,
    unsubscribeRide,
    at: (value: number) => {
      now = value;
    },
    update: (patch: Partial<RoomStoreState>) => {
      const previous = state;
      state = { ...state, ...patch };
      for (const listener of subscribers) listener(state, previous);
    },
    receive: (payload: unknown) => {
      for (const listener of rideListeners) listener(payload);
    },
  };
}

describe('GroupRideSync acceptance (§3.2)', () => {
  it('accepts seq 0 after 6001 ms silence without a members change', () => {
    const { sync, receive, at } = setup();
    receive(packet({ seq: 1200 }));
    at(7001);
    receive(packet({ seq: 0, distM: 500 }));
    at(7001 + SYNC_INTERP_DELAY_MS + 100);
    expect(sync.friends()).toEqual([
      { userId: lan, nickname: 'Lan', motion: { ...motion, distM: 503 } },
    ]);
  });

  it('rejects seq 0 after only 5000 ms silence and keeps predicting the old track', () => {
    const { sync, receive, at } = setup();
    receive(packet({ seq: 1200 }));
    at(6000);
    receive(packet({ seq: 0, distM: 500 }));
    at(6000 + SYNC_INTERP_DELAY_MS + 100);
    // Old track is 5100 ms old at delayed time: cap at the specified 4000 ms.
    expect(sync.friends()).toEqual([
      { userId: lan, nickname: 'Lan', motion: { ...motion, distM: 220 } },
    ]);
  });

  it('keeps moving 2900 ms after each heartbeat at 10 m/s', () => {
    const { sync, receive, at } = setup();
    for (let seq = 0; seq < 4; seq++) {
      const receivedAt = 1000 + seq * 3000;
      const distM = 100 + seq * 90;
      at(receivedAt);
      receive(packet({ seq, distM }));
      at(receivedAt + 2800);
      expect(sync.friends()).toEqual([
        {
          userId: lan,
          nickname: 'Lan',
          motion: {
            ...motion,
            distM: predictDistM({ ...motion, distM }, 2800 - SYNC_INTERP_DELAY_MS),
          },
        },
      ]);
      at(receivedAt + 2900);
      expect(sync.friends()).toEqual([
        {
          userId: lan,
          nickname: 'Lan',
          motion: {
            ...motion,
            distM: predictDistM({ ...motion, distM }, 2900 - SYNC_INTERP_DELAY_MS),
          },
        },
      ]);
    }
  });

  it('sends seq 0, rate limits at 100 ms, heartbeats at 3000 ms, then sends braking', () => {
    const { sync, sendRide, at } = setup();
    // Leave sends pending: last and seq must be committed synchronously.
    sendRide.mockImplementation(() => new Promise<boolean>(() => {}));
    sync.tick(ride(), false);
    expect(sendRide).toHaveBeenCalledExactlyOnceWith({ userId: self, seq: 0, ...motion });
    at(1100);
    sync.tick(ride({ distM: 103, speedMps: 5 }), false);
    expect(sendRide).toHaveBeenCalledTimes(1);
    // SPEED_SCALE = 3: 100 + 10 * 3 * elapsedMs / 1000.
    for (let elapsedMs = 200; elapsedMs < 3000; elapsedMs += 100) {
      at(1000 + elapsedMs);
      sync.tick(ride({ distM: 100 + (30 * elapsedMs) / 1000 }), false);
      expect(sendRide).toHaveBeenCalledTimes(1);
    }
    at(4000);
    sync.tick(ride({ distM: 190 }), false);
    expect(sendRide).toHaveBeenNthCalledWith(2, { userId: self, seq: 1, ...motion, distM: 190 });
    at(4300);
    // Predicted distance is 199: only speed changes by 5 m/s.
    sync.tick(ride({ distM: 199, speedMps: 5 }), false);
    expect(sendRide).toHaveBeenNthCalledWith(3, {
      userId: self,
      seq: 2,
      ...motion,
      distM: 199,
      speedMps: 5,
    });
    expect(sendRide).toHaveBeenCalledTimes(3);
  });

  it('sends zero speed when the first tick is paused', () => {
    const { sync, sendRide } = setup();
    sync.tick(ride(), true);
    expect(sendRide).toHaveBeenCalledExactlyOnceWith({
      userId: self,
      seq: 0,
      ...motion,
      speedMps: 0,
    });
  });

  it('sends a running-to-paused speed change without mutating the ride state', () => {
    const { sync, sendRide, at } = setup();
    sync.tick(ride(), false);
    at(1300);
    const state = ride({ distM: 109 });
    sync.tick(state, true);
    expect(sendRide).toHaveBeenNthCalledWith(2, {
      userId: self,
      seq: 1,
      ...motion,
      distM: 109,
      speedMps: 0,
    });
    expect(sendRide).toHaveBeenCalledTimes(2);
    expect(state).toEqual({ ...motion, distM: 109 });
  });

  it.each(['idle', 'lobby', 'busy'] as const)('does not send or consume seq in %s', (status) => {
    const { sync, sendRide, update, at } = setup(status);
    sync.tick(ride(), false);
    at(5000);
    sync.tick(ride({ distM: 220 }), false);
    expect(sendRide).not.toHaveBeenCalled();
    update({ status: 'started' });
    sync.tick(ride({ distM: 220 }), false);
    expect(sendRide).toHaveBeenCalledExactlyOnceWith({
      userId: self,
      seq: 0,
      ...motion,
      distM: 220,
    });
    update({ status });
    at(8000);
    sync.tick(ride({ distM: 310 }), false);
    expect(sendRide).toHaveBeenCalledTimes(1);
    update({ status: 'started' });
    sync.tick(ride({ distM: 310 }), false);
    expect(sendRide).toHaveBeenNthCalledWith(2, { userId: self, seq: 1, ...motion, distM: 310 });
  });

  it('registers onRide in the constructor and samples using the local receipt clock', () => {
    const { sync, receive, onRide, at } = setup();
    expect(onRide).toHaveBeenCalledTimes(1);
    expect(sync.friends()).toEqual([]);
    receive(packet());
    expect(sync.friends()).toEqual([{ userId: lan, nickname: 'Lan', motion }]);
    at(1250); // t = 1250 - 250 = 1000: still exactly the received sample.
    expect(sync.friends()).toEqual([{ userId: lan, nickname: 'Lan', motion }]);
    at(1500); // t = 1250: extrapolate 250 ms => 100 + 10 * 3 * 0.25 = 107.5.
    expect(sync.friends()).toEqual([
      { userId: lan, nickname: 'Lan', motion: { ...motion, distM: 107.5 } },
    ]);
  });

  it('interpolates all four motion fields between two samples with hand-calculated values', () => {
    const { sync, receive, at } = setup();
    receive(packet());
    at(1400);
    receive(packet({ seq: 1, distM: 124, lateralM: 1.5, speedMps: 14, leanRad: 0.75 }));
    at(1450);
    // t = 1200, ratio = (1200 - 1000) / (1400 - 1000) = 0.5.
    expect(sync.friends()).toEqual([
      {
        userId: lan,
        nickname: 'Lan',
        motion: { distM: 112, lateralM: 0.5, speedMps: 12, leanRad: 0.5 },
      },
    ]);
  });

  it.each([
    { label: 'null', payload: null },
    { label: 'missing fields', payload: { userId: lan, seq: 0 } },
    { label: 'negative distance', payload: packet({ distM: -1 }) },
    { label: 'nonfinite speed', payload: packet({ speedMps: Infinity }) },
    { label: 'extra field', payload: { ...packet(), atMs: 0 } },
    { label: 'invalid UUID', payload: packet({ userId: 'lan' }) },
    { label: 'self echo', payload: packet({ userId: self }) },
    { label: 'unknown member', payload: packet({ userId: stranger }) },
  ])('ignores $label without polluting tracks', ({ payload }) => {
    const { sync, receive, update } = setup();
    receive(payload);
    expect(sync.friends()).toEqual([]);
    // Even an unknown sender later joining must not reveal a cached packet.
    update({ members: [me, friend, { ...other, userId: stranger }] });
    expect(sync.friends()).toEqual([]);
    receive(packet());
    expect(sync.friends()).toEqual([{ userId: lan, nickname: 'Lan', motion }]);
  });

  it('rejects older and duplicate seq even when they arrive later', () => {
    const { sync, receive, at } = setup();
    receive(packet({ seq: 7, speedMps: 0 }));
    at(1300);
    receive(packet({ seq: 6, distM: 999 }));
    receive(packet({ seq: 7, distM: 888 }));
    at(1600);
    expect(sync.friends()).toEqual([
      { userId: lan, nickname: 'Lan', motion: { ...motion, speedMps: 0 } },
    ]);
  });

  it('returns tracked friends in current members order and uses current nicknames', () => {
    const { sync, receive, update } = setup();
    update({ members: [other, me, friend] });
    receive(packet());
    receive(packet({ userId: hoa, distM: 200 }));
    expect(sync.friends()).toEqual([
      { userId: hoa, nickname: 'Hoa', motion: { ...motion, distM: 200 } },
      { userId: lan, nickname: 'Lan', motion },
    ]);
    update({ members: [{ ...friend, nickname: 'Lan mới' }, me, other] });
    expect(sync.friends()).toEqual([
      { userId: lan, nickname: 'Lan mới', motion },
      { userId: hoa, nickname: 'Hoa', motion: { ...motion, distM: 200 } },
    ]);
  });

  it('removes a departed track and accepts seq 0 on rejoin', () => {
    const { sync, receive, update, at } = setup();
    receive(packet({ seq: 42 }));
    update({ members: [me] });
    expect(sync.friends()).toEqual([]);
    receive(packet({ seq: 43 }));
    update({ members: [me, friend] });
    expect(sync.friends()).toEqual([]);
    at(1100);
    receive(packet({ seq: 0, distM: 400 }));
    expect(sync.friends()).toEqual([
      { userId: lan, nickname: 'Lan', motion: { ...motion, distM: 400 } },
    ]);
  });

  it('warns for a friend 2100 m behind with the member nickname', () => {
    const { sync, receive } = setup();
    receive(packet({ distM: 100, speedMps: 0 }));
    expect(sync.warnings(2200)).toEqual([
      { userId: lan, nickname: 'Lan', behindM: 2100, self: false },
    ]);
  });

  it.each([true, false])('warns for self 2500 m behind (self in members: %s)', (present) => {
    const { sync, receive, update } = setup();
    if (!present) update({ members: [friend] });
    receive(packet({ distM: 3000, speedMps: 0 }));
    expect(sync.warnings(500)).toEqual([
      { userId: self, nickname: present ? 'Minh' : '', behindM: 2500, self: true },
    ]);
  });

  it('orders warnings with self first, then friends in members order, relative to the leader', () => {
    const { sync, receive, update } = setup();
    update({ members: [other, friend, me] });
    receive(packet({ userId: hoa, distM: 5000, speedMps: 0 }));
    receive(packet({ distM: 2000, speedMps: 0 }));
    expect(sync.warnings(1000)).toEqual([
      { userId: self, nickname: 'Minh', behindM: 4000, self: true },
      { userId: lan, nickname: 'Lan', behindM: 3000, self: false },
    ]);
    update({ members: [friend, other, me, { ...other, userId: stranger, nickname: 'An' }] });
    receive(packet({ userId: stranger, distM: 2500, speedMps: 0 }));
    expect(sync.warnings(1000)).toEqual([
      { userId: self, nickname: 'Minh', behindM: 4000, self: true },
      { userId: lan, nickname: 'Lan', behindM: 3000, self: false },
      { userId: stranger, nickname: 'An', behindM: 2500, self: false },
    ]);
  });

  it('retains warnings at 1900 m, clears at 1700 m, and does not reenter at 1900 m', () => {
    const { sync, receive } = setup();
    receive(packet({ speedMps: 0 }));
    expect(sync.warnings(2200)).toEqual([
      { userId: lan, nickname: 'Lan', behindM: 2100, self: false },
    ]);
    expect(sync.warnings(2000)).toEqual([
      { userId: lan, nickname: 'Lan', behindM: 1900, self: false },
    ]);
    expect(sync.warnings(1800)).toEqual([]);
    expect(sync.warnings(2000)).toEqual([]);
  });

  it('clears warnings when all friends leave', () => {
    const { sync, receive, update } = setup();
    receive(packet({ speedMps: 0 }));
    expect(sync.warnings(2200)).toEqual([
      { userId: lan, nickname: 'Lan', behindM: 2100, self: false },
    ]);
    update({ members: [me] });
    expect(sync.warnings(2200)).toEqual([]);
  });

  it('unsubscribes exactly once and ignores ticks and new or queued payloads after dispose', () => {
    const { sync, receive, onRide, unsubscribeRide, sendRide, at } = setup();
    const listener = onRide.mock.calls[0]?.[0];
    expect(listener).toBeTypeOf('function');
    if (!listener) throw new Error('Constructor must register onRide');
    sync.dispose();
    sync.dispose();
    expect(unsubscribeRide).toHaveBeenCalledTimes(1);
    at(10000);
    sync.tick(ride(), false);
    expect(sendRide).not.toHaveBeenCalled();
    receive(packet());
    listener(packet({ seq: 1, distM: 900 }));
    expect(sync.friends()).toEqual([]);
  });
});
