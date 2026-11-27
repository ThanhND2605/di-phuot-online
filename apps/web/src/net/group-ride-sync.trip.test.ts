import { describe, expect, it, vi } from 'vitest';
import type { StoreApi } from 'zustand/vanilla';
import { parseRoadNetwork, tripProgressM, SYNC_INTERP_DELAY_MS } from '@phuot/shared';
import type {
  LobbyMember,
  NetPos,
  NetworkSegment,
  RideMotion,
  RideSnapshot,
  Trip,
} from '@phuot/shared';
import { GroupRideSync } from './group-ride-sync';
import type { RoomStoreState } from './room-store';

const self = '00000000-0000-4000-8000-000000000001';
const lan = '00000000-0000-4000-8000-000000000002';
const hoa = '00000000-0000-4000-8000-000000000003';
const me: LobbyMember = { userId: self, nickname: 'Minh', joinedAt: 0, isHost: true };
const friend: LobbyMember = { userId: lan, nickname: 'Lan', joinedAt: 1, isHost: false };
const other: LobbyMember = { userId: hoa, nickname: 'Hoa', joinedAt: 2, isHost: false };
const motion: RideMotion = { distM: 100, lateralM: -0.5, speedMps: 0, leanRad: 0.25 };
const ride = (
  overrides: Partial<Parameters<GroupRideSync['tick']>[0]> = {},
): Parameters<GroupRideSync['tick']>[0] => ({ ...motion, ...overrides });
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

function segment(id: string, lengthM: number, startX: number, endX: number): NetworkSegment {
  return {
    id,
    name: id,
    lengthM,
    stops:
      id === 'main'
        ? [
            {
              id: 'ben-xe',
              name: 'Bến xe',
              kind: 'finish',
              lat: 0,
              lon: 0,
              distM: 10000,
              offsetM: 0,
            },
          ]
        : [],
    points: [
      { distM: 0, x: startX },
      { distM: lengthM, x: endX },
    ].map(({ distM, x }) => ({ distM, x, y: 0, lat: 0, lon: x / 111320, elevM: 100 })),
  };
}
const network = parseRoadNetwork({
  schemaVersion: 1,
  id: 'trip-network',
  name: 'Synthetic loop and dead-end branch',
  attribution: ['Synthetic test data'],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  segments: [
    segment('main', 10000, 0, 10000),
    segment('loop', 8000, 10000, 500),
    segment('branch', 3000, 5000, 8000),
  ],
  junctions: [
    {
      id: 'vao-vong',
      attachments: [
        { segmentId: 'main', distM: 10000 },
        { segmentId: 'loop', distM: 0 },
      ],
    },
    {
      id: 'dong-vong',
      attachments: [
        { segmentId: 'main', distM: 500 },
        { segmentId: 'loop', distM: 8000 },
      ],
    },
    {
      id: 'nga-re',
      attachments: [
        { segmentId: 'main', distM: 5000 },
        { segmentId: 'branch', distM: 0 },
      ],
    },
  ],
});
const trip: Trip = {
  mainSegmentId: 'main',
  busStopId: 'ben-xe',
  loopSegmentId: 'loop',
  progressExcludedJunctionIds: ['dong-vong'],
};
const origin: NetPos = { segmentId: 'main', distM: 0, dir: 1 };

const progress = (pos: NetPos): number => tripProgressM(network, trip, pos);

describe('GroupRideSync T22F trip warning acceptance', () => {
  it('progress selects Minh: 10000 + 2000 = 12000 > 9000; Lan gap (10000 - 9000) + 2000 = 3000 m', () => {
    const { sync, receive } = setup();
    sync.setNetwork(network, origin, progress);
    sync.tick(ride({ segmentId: 'loop', dir: 1, distM: 2000 }), false);
    receive(packet({ segmentId: 'main', dir: 1, distM: 9000 }));
    expect(sync.networkWarnings()).toEqual([
      { userId: lan, nickname: 'Lan', behindM: 3000, self: false },
    ]);
  });

  it('without progress Lan leads: 500 + (8000 - 2000) = 6500 < 9000; Minh gap (10000 - 9000) + 2000 = 3000 m', () => {
    const { sync, receive } = setup();
    sync.setNetwork(network, origin);
    sync.tick(ride({ segmentId: 'loop', dir: 1, distM: 2000 }), false);
    receive(packet({ segmentId: 'main', dir: 1, distM: 9000 }));
    expect(sync.networkWarnings()).toEqual([
      { userId: self, nickname: 'Minh', behindM: 3000, self: true },
    ]);
  });

  it('excludes finished Lan despite 9000 - 1000 = 8000 m gap: 0 warnings', () => {
    const { sync, receive } = setup();
    sync.setNetwork(network, origin, progress);
    sync.tick(ride({ segmentId: 'main', dir: 1, distM: 9000 }), false);
    receive(packet({ segmentId: 'main', dir: 1, distM: 1000, activity: 'finished' }));
    expect(sync.networkWarnings()).toEqual([]);
  });

  // Without the exclusion Lan (progress 9500) would lead: Minh 2500 m and Hoa 5500 m behind.
  it('excludes finished leader Lan at 9500: Hoa gap 7000 - 4000 = 3000 m, Minh leads, not 9500 - 4000 = 5500 m', () => {
    const { sync, receive, update } = setup();
    update({ members: [me, friend, other] });
    sync.setNetwork(network, origin, progress);
    sync.tick(ride({ segmentId: 'main', dir: 1, distM: 7000 }), false);
    receive(packet({ segmentId: 'main', dir: 1, distM: 9500, activity: 'finished' }));
    receive(packet({ userId: hoa, segmentId: 'main', dir: 1, distM: 4000 }));
    expect(sync.networkWarnings()).toEqual([
      { userId: hoa, nickname: 'Hoa', behindM: 3000, self: false },
    ]);
  });

  it('finished Minh suppresses 9000 - 1000 = 8000 m gap: 0 warnings', () => {
    const { sync, receive } = setup();
    sync.setNetwork(network, origin, progress);
    sync.tick(ride({ segmentId: 'main', dir: 1, distM: 9000 }), false, {
      activity: 'finished',
    });
    receive(packet({ segmentId: 'main', dir: 1, distM: 1000 }));
    expect(sync.networkWarnings()).toEqual([]);
  });

  it('counts Lan again after finished then riding: 9000 - 1000 = 8000 m, warnings 0 then 1', () => {
    const { sync, receive, at } = setup();
    sync.setNetwork(network, origin, progress);
    sync.tick(ride({ segmentId: 'main', dir: 1, distM: 9000 }), false);
    receive(packet({ segmentId: 'main', dir: 1, distM: 1000, activity: 'finished' }));
    const finishedWarnings = sync.networkWarnings();
    at(1500);
    receive(packet({ seq: 1, segmentId: 'main', dir: 1, distM: 1000, activity: 'riding' }));
    at(1500 + SYNC_INTERP_DELAY_MS + 1);
    expect([finishedWarnings, sync.networkWarnings()]).toEqual([
      [],
      [{ userId: lan, nickname: 'Lan', behindM: 8000, self: false }],
    ]);
  });

  it('progress hysteresis: (10000 - 9900) + 2000 = 2100, 2000 - 100 = 1900, 2000 - 300 = 1700 m', () => {
    const { sync, receive, at } = setup();
    sync.setNetwork(network, origin, progress);
    sync.tick(ride({ segmentId: 'loop', dir: 1, distM: 2000 }), false);
    const warnings = [];
    for (const [seq, segmentId, distM] of [
      [0, 'main', 9900],
      [1, 'loop', 100],
      [2, 'loop', 300],
    ] as const) {
      const receivedAt = 1000 + seq * 500;
      at(receivedAt);
      receive(packet({ seq, segmentId, dir: 1, distM }));
      at(receivedAt + SYNC_INTERP_DELAY_MS + 1);
      warnings.push(sync.networkWarnings());
    }
    expect(warnings).toEqual([
      [{ userId: lan, nickname: 'Lan', behindM: 2100, self: false }],
      [{ userId: lan, nickname: 'Lan', behindM: 1900, self: false }],
      [],
    ]);
  });
});
