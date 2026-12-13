import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StoreApi } from 'zustand/vanilla';
import {
  parseRoadNetwork,
  RideSnapshotSchema,
  pushSample,
  sampleTrack,
  SYNC_HEARTBEAT_MS,
  SYNC_INTERP_DELAY_MS,
  type LobbyMember,
  type RideMotion,
  type RideSnapshot,
  type RideState,
} from '@phuot/shared';
import { GroupRideSync } from './group-ride-sync';
import type { RoomStoreState } from './room-store';
interface PartnerSnapshot {
  userId: string;
  passengerId?: string;
  tandemEpoch?: number;
}
interface TandemBridge {
  snapshotFields(): { passengerId?: string; tandemEpoch?: number };
  isPassenger(): boolean;
  onSnapshot(s: PartnerSnapshot): void;
}
function bridge(passenger = false): TandemBridge {
  return { snapshotFields: vi.fn(() => ({})), isPassenger: () => passenger, onSnapshot: vi.fn() };
}
function hasMotionOf(value: unknown): value is { motionOf(userId: string): RideMotion | null } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'motionOf' in value &&
    typeof value.motionOf === 'function'
  );
}
const self = '00000000-0000-4000-8000-000000000001';
const lan = '00000000-0000-4000-8000-000000000002';
const hoa = '00000000-0000-4000-8000-000000000003';
const stranger = '00000000-0000-4000-8000-000000000004';
const me: LobbyMember = { userId: self, nickname: 'Minh', joinedAt: 0, isHost: true };
const friend: LobbyMember = { userId: lan, nickname: 'Lan', joinedAt: 1, isHost: false };
const other: LobbyMember = { userId: hoa, nickname: 'Hoa', joinedAt: 2, isHost: false };
const motion: RideMotion = { distM: 100, lateralM: -0.5, speedMps: 0, leanRad: 0.25 };
const ride = (overrides: Partial<RideState> = {}): RideState => ({ ...motion, ...overrides });
const packet = (overrides: Partial<RideSnapshot> = {}): RideSnapshot =>
  RideSnapshotSchema.parse({
    userId: lan,
    seq: 0,
    ...motion,
    ...overrides,
  });
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});
function setup(tandem?: TandemBridge) {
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
    status: 'started',
    userId: self,
    room: undefined,
    members: [me, friend, other],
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
  const sync: GroupRideSync = Reflect.construct(GroupRideSync, [store, self, () => now, tandem]);
  cleanups.push(() => sync.dispose());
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

const network = parseRoadNetwork({
  schemaVersion: 1,
  id: 'tandem-network',
  name: 'Tandem fixture',
  attribution: ['Synthetic test data'],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  junctions: [],
  segments: [
    {
      id: 'main',
      name: 'Main',
      lengthM: 10000,
      stops: [],
      points: [0, 10000].map((distM) => ({
        lat: 0,
        lon: distM / 111320,
        x: distM,
        y: 0,
        elevM: 100,
        distM,
      })),
    },
  ],
});
describe('T31 GroupRideSync tandem bridge', () => {
  it('adds the current tandem snapshot fields on every send', () => {
    const t = bridge();
    let fields = { passengerId: lan, tandemEpoch: 0 };
    t.snapshotFields = () => fields;
    const h = setup(t);
    h.sync.tick(ride(), false);
    expect(h.sendRide).toHaveBeenNthCalledWith(1, { userId: self, seq: 0, ...motion, ...fields });
    fields = { passengerId: hoa, tandemEpoch: 2 };
    h.at(1000 + SYNC_HEARTBEAT_MS);
    h.sync.tick(ride(), false);
    expect(h.sendRide).toHaveBeenNthCalledWith(2, { userId: self, seq: 1, ...motion, ...fields });
  });
  it('preserves the exact legacy snapshot without a bridge', () => {
    const h = setup();
    h.sync.tick(ride(), false);
    expect(h.sendRide).toHaveBeenCalledExactlyOnceWith({ userId: self, seq: 0, ...motion });
  });
  it('omits optional fields when bridge returns an empty object', () => {
    const h = setup(bridge());
    h.sync.tick(ride(), false);
    expect(h.sendRide).toHaveBeenCalledExactlyOnceWith({ userId: self, seq: 0, ...motion });
  });
  it('passenger sends immediately then only on heartbeat despite position, speed and pause changes', () => {
    const h = setup(bridge(true));
    h.sync.tick(ride(), false);
    expect(h.sendRide).toHaveBeenCalledTimes(1);
    for (const elapsed of [200, 1000, SYNC_HEARTBEAT_MS - 1]) {
      h.at(1000 + elapsed);
      h.sync.tick(ride({ distM: elapsed, speedMps: 20 }), false);
    }
    expect(h.sendRide).toHaveBeenCalledTimes(1);
    h.at(1000 + SYNC_HEARTBEAT_MS);
    h.sync.tick(ride({ distM: 500, speedMps: 20 }), true);
    expect(h.sendRide).toHaveBeenNthCalledWith(2, {
      userId: self,
      seq: 1,
      ...motion,
      distM: 500,
      speedMps: 0,
    });
    h.at(1000 + 2 * SYNC_HEARTBEAT_MS - 1);
    h.sync.tick(ride({ distM: 900, speedMps: 30 }), false);
    expect(h.sendRide).toHaveBeenCalledTimes(2);
    h.at(1000 + 2 * SYNC_HEARTBEAT_MS);
    h.sync.tick(ride(), false);
    expect(h.sendRide).toHaveBeenCalledTimes(3);
  });
  it('driver still sends significant movement before heartbeat', () => {
    const h = setup(bridge(false));
    h.sync.tick(ride(), false);
    h.at(2000);
    h.sync.tick(ride({ distM: 500, speedMps: 20 }), false);
    expect(h.sendRide).toHaveBeenCalledTimes(2);
  });
  it('forwards every valid member snapshot including missing tandem fields', () => {
    const t = bridge();
    const h = setup(t);
    h.receive(packet({ passengerId: hoa, tandemEpoch: 2 }));
    h.receive(packet({ seq: 1 }));
    expect(t.onSnapshot).toHaveBeenNthCalledWith(1, {
      userId: lan,
      passengerId: hoa,
      tandemEpoch: 2,
    });
    expect(t.onSnapshot).toHaveBeenNthCalledWith(2, {
      userId: lan,
      passengerId: undefined,
      tandemEpoch: undefined,
    });
    expect(t.onSnapshot).toHaveBeenCalledTimes(2);
  });
  it('ignores invalid, self and nonmember snapshots for the tandem bridge', () => {
    const t = bridge();
    const h = setup(t);
    for (const payload of [
      null,
      {},
      { ...packet(), seq: -1 },
      packet({ userId: self }),
      packet({ userId: stranger }),
    ])
      h.receive(payload);
    expect(t.onSnapshot).not.toHaveBeenCalled();
  });
  it('hides a carried member using the newest driver snapshot and restores them after dismount', () => {
    const h = setup();
    h.receive(packet({ userId: hoa, distM: 0 }));
    h.receive(packet({ passengerId: hoa, tandemEpoch: 1, seq: 2 }));
    expect(h.sync.friends().map((f) => f.userId)).toEqual([lan]);
    h.receive(packet({ seq: 1 })); // A late packet cannot make the passenger reappear.
    expect(h.sync.friends().map((f) => f.userId)).toEqual([lan]);
    h.receive(packet({ seq: 3 }));
    expect(h.sync.friends().map((f) => f.userId)).toEqual([lan, hoa]);
  });
  it('does not treat self-referential passengerId as another rider carrying that member', () => {
    const h = setup();
    h.receive(packet({ passengerId: lan, tandemEpoch: 0 }));
    expect(h.sync.friends().map((f) => f.userId)).toEqual([lan]);
  });
  it('clears existing distance warnings for a passenger and keeps warnings for separate bikes', () => {
    const h = setup();
    h.receive(packet({ distM: 100 }));
    h.receive(packet({ userId: hoa, distM: 0 }));
    expect(h.sync.warnings(3000).map((w) => w.userId)).toEqual([lan, hoa]);
    h.receive(packet({ seq: 1, distM: 100, passengerId: hoa, tandemEpoch: 0 }));
    expect(h.sync.warnings(3000)).toEqual([
      { userId: lan, nickname: 'Lan', behindM: 2900, self: false },
    ]);
  });
  it('clears network warnings for carried members while keeping separate bikes', () => {
    const h = setup();
    h.sync.setNetwork(network, { segmentId: 'main', distM: 0, dir: 1 });
    h.sync.tick({ ...ride({ distM: 3000 }), segmentId: 'main', dir: 1 }, false);
    h.receive(packet({ distM: 100, segmentId: 'main', dir: 1 }));
    h.receive(packet({ userId: hoa, distM: 0, segmentId: 'main', dir: 1 }));
    expect(h.sync.networkWarnings().map((w) => w.userId)).toEqual([lan, hoa]);
    h.receive(
      packet({ seq: 1, distM: 100, passengerId: hoa, tandemEpoch: 0, segmentId: 'main', dir: 1 }),
    );
    expect(h.sync.networkWarnings()).toEqual([
      { userId: lan, nickname: 'Lan', behindM: 2900, self: false },
    ]);
  });
  it('does not warn for self when another member carries self', () => {
    const h = setup();
    h.sync.setNetwork(network, { segmentId: 'main', distM: 0, dir: 1 });
    h.sync.tick({ ...ride({ distM: 0 }), segmentId: 'main', dir: 1 }, false);
    h.receive(
      packet({ distM: 3000, passengerId: self, tandemEpoch: 0, segmentId: 'main', dir: 1 }),
    );
    expect(h.sync.warnings(0)).toEqual([]);
    expect(h.sync.networkWarnings()).toEqual([]);
  });
  it('retains passenger track access via motionOf while hiding their separate bike', () => {
    const h = setup();
    h.receive(packet({ userId: hoa, distM: 12 }));
    h.receive(packet({ passengerId: hoa, tandemEpoch: 0 }));
    if (!hasMotionOf(h.sync)) throw new Error('Expected GroupRideSync.motionOf function');
    expect(h.sync.motionOf(hoa)).toEqual({ ...motion, distM: 12 });
    expect(h.sync.friends().map((f) => f.userId)).toEqual([lan]);
  });
  it('motionOf samples the track at now, returns null without track and after departure', () => {
    const h = setup();
    if (!hasMotionOf(h.sync)) throw new Error('Expected GroupRideSync.motionOf function');
    expect(h.sync.motionOf(lan)).toBeNull();
    expect(h.sync.motionOf(stranger)).toBeNull();
    h.receive(packet({ speedMps: 10 }));
    h.at(2000);
    h.receive(packet({ seq: 1, distM: 200, speedMps: 10 }));
    const track = pushSample(
      pushSample([], { atMs: 1000, seq: 0, motion: { ...motion, speedMps: 10 } }),
      { atMs: 2000, seq: 1, motion: { ...motion, distM: 200, speedMps: 10 } },
    );
    for (const now of [2000, 2000 + SYNC_INTERP_DELAY_MS + 500]) {
      h.at(now);
      expect(h.sync.motionOf(lan)).toEqual(sampleTrack(track, now));
    }
    h.update({ members: [me] });
    expect(h.sync.motionOf(lan)).toBeNull();
  });
});
