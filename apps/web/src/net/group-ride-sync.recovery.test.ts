import { afterEach, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { createTandemSession } from '@phuot/shared';
import { GroupRideSync, type TandemBridge } from './group-ride-sync';
import type { RoomStoreState } from './room-store';
import { createTandemStore } from './tandem-store';

const me = '11111111-1111-4111-8111-111111111111';
const partner = '22222222-2222-4222-8222-222222222222';
const other = '33333333-3333-4333-8333-333333333333';
const cleanup: (() => void)[] = [];
afterEach(() => {
  cleanup
    .splice(0)
    .reverse()
    .forEach((fn) => fn());
});
function setup() {
  let now = 100;
  const listeners = new Set<(payload: unknown) => void>();
  const room = createStore<RoomStoreState>(() => ({
    status: 'started',
    userId: me,
    room: undefined,
    hostLeft: false,
    error: undefined,
    members: [me, partner, other].map((userId) => ({
      userId,
      nickname: userId,
      joinedAt: 0,
      isHost: userId === me,
    })),
    create: vi.fn(),
    join: vi.fn(),
    rejoin: vi.fn(),
    start: vi.fn(),
    leave: vi.fn(),
    sendRide: vi.fn(async () => true),
    onRide: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  }));
  const onSnapshot = vi.fn<TandemBridge['onSnapshot']>();
  const bridge: TandemBridge = { snapshotFields: () => ({}), isPassenger: () => true, onSnapshot };
  const sync = new GroupRideSync(room, me, () => now, bridge);
  cleanup.push(() => sync.dispose());
  return {
    onSnapshot,
    at: (value: number) => {
      now = value;
    },
    receive: (seq: number, userId = partner) => {
      const payload = {
        userId,
        seq,
        distM: 0,
        lateralM: 0,
        speedMps: 0,
        leanRad: 0,
        tandemEpoch: 4,
      };
      listeners.forEach((listener) => listener(payload));
    },
  };
}
it('R4 duplicate and delayed snapshots do not reach the bridge; seq tracking is per rider', () => {
  const h = setup();
  h.receive(5);
  h.at(5000);
  h.receive(5);
  h.receive(4);
  h.receive(0);
  expect(h.onSnapshot).toHaveBeenCalledTimes(1);
  h.receive(1, other);
  h.receive(6);
  expect(h.onSnapshot.mock.calls.map(([s]) => [s.userId, s.tandemEpoch])).toEqual([
    [partner, 4],
    [other, 4],
    [partner, 4],
  ]);
});
it.each([undefined, me])(
  'R4 store dispatches partner-state with snapshot fields, passengerId=%s',
  (passengerId) => {
    const store = createTandemStore({
      me,
      room: { sendSignal: async () => true, onSignal: () => () => {} },
      now: () => 100,
      newId: () => 'id',
      setInterval: () => 0,
      clearInterval: () => {},
      getCtx: () => ({ phase: 'riding', speedMps: 0, busy: false, share: null, pos: null }),
      initial: {
        ...createTandemSession(me),
        state: {
          kind: 'paired',
          partnerId: partner,
          role: 'passenger',
          epoch: 4,
          partnerConnected: true,
          partnerLastSeenMs: 0,
        },
      },
    });
    cleanup.push(() => store.getState().dispose());
    const dispatch = vi.spyOn(store.getState(), 'dispatch');
    store.getState().notePartnerSnapshot({ userId: other, passengerId, tandemEpoch: 3 });
    expect(dispatch).not.toHaveBeenCalled();
    store.getState().notePartnerSnapshot({ userId: partner, passengerId, tandemEpoch: 3 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'partner-state', passengerId, tandemEpoch: 3 });
  },
);
