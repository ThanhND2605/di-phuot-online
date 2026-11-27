import { describe, expect, it, vi } from 'vitest';
import type { StoreApi } from 'zustand/vanilla';
import { parseRoadNetwork, RideSnapshotSchema, SYNC_INTERP_DELAY_MS } from '@phuot/shared';
import type { LobbyMember, NetPos, NetworkSegment, RideMotion, RideSnapshot } from '@phuot/shared';
import { GroupRideSync } from './group-ride-sync';
import type { RoomStoreState } from './room-store';

const self = '00000000-0000-4000-8000-000000000001';
const lan = '00000000-0000-4000-8000-000000000002';
const hoa = '00000000-0000-4000-8000-000000000003';
const stranger = '00000000-0000-4000-8000-000000000004';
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

function segment(id: string, lengthM: number, startX: number, vertical: boolean): NetworkSegment {
  return {
    id,
    name: id,
    lengthM,
    stops: [],
    points: [0, lengthM].map((distM) => ({
      lat: (vertical ? distM : 0) / 111320,
      lon: (startX + (vertical ? 0 : distM)) / 111320,
      x: startX + (vertical ? 0 : distM),
      y: vertical ? distM : 0,
      elevM: 100,
      distM,
    })),
  };
}
const network = parseRoadNetwork({
  schemaVersion: 1,
  id: 'sync-network',
  name: 'Sync fixture',
  attribution: ['Synthetic test data'],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  segments: [segment('main', 10000, 0, false), segment('branch', 3000, 5000, true)],
  junctions: [
    {
      id: 'fork',
      attachments: [
        { segmentId: 'main', distM: 5000 },
        { segmentId: 'branch', distM: 0 },
      ],
    },
  ],
});
const origin: NetPos = { segmentId: 'main', distM: 0, dir: 1 };

describe('GroupRideSync E5 outgoing acceptance', () => {
  it('sends the exact network, world position, heading and eating activity fields', () => {
    const { sync, sendRide } = setup();
    const position = { segmentId: 'main', dir: -1 as const, x: 10, y: -20, headingRad: 1 };
    sync.tick(ride(position), false, { activity: 'eating' });
    expect(sendRide).toHaveBeenCalledExactlyOnceWith({
      userId: self,
      seq: 0,
      ...motion,
      ...position,
      activity: 'eating',
    });
    for (const [sent] of sendRide.mock.calls) expect(RideSnapshotSchema.parse(sent)).toEqual(sent);
  });

  it('sends heavy crash tier with crash activity', () => {
    const { sync, sendRide } = setup();
    sync.tick(ride(), false, { activity: 'crash', crashTier: 'heavy' });
    expect(sendRide).toHaveBeenCalledExactlyOnceWith({
      userId: self,
      seq: 0,
      ...motion,
      activity: 'crash',
      crashTier: 'heavy',
    });
    for (const [sent] of sendRide.mock.calls) expect(RideSnapshotSchema.parse(sent)).toEqual(sent);
  });

  it('drops a stray crash tier from riding activity', () => {
    const { sync, sendRide } = setup();
    sync.tick(ride(), false, { activity: 'riding', crashTier: 'heavy' });
    expect(sendRide).toHaveBeenCalledExactlyOnceWith({
      userId: self,
      seq: 0,
      ...motion,
      activity: 'riding',
    });
    expect(sendRide.mock.calls[0]?.[0]).not.toHaveProperty('crashTier');
    for (const [sent] of sendRide.mock.calls) expect(RideSnapshotSchema.parse(sent)).toEqual(sent);
  });

  it('omits activity when no activity argument is supplied', () => {
    const { sync, sendRide } = setup();
    sync.tick(ride(), false);
    expect(sendRide).toHaveBeenCalledExactlyOnceWith({ userId: self, seq: 0, ...motion });
    expect(sendRide.mock.calls[0]?.[0]).not.toHaveProperty('activity');
    for (const [sent] of sendRide.mock.calls) expect(RideSnapshotSchema.parse(sent)).toEqual(sent);
  });

  it.each([{ segmentId: 'main' }, { dir: -1 as const }, { x: 10 }, { y: -20 }])(
    'omits incomplete position pair %j',
    (partial) => {
      const { sync, sendRide } = setup();
      sync.tick(ride(partial), false);
      expect(sendRide).toHaveBeenCalledExactlyOnceWith({ userId: self, seq: 0, ...motion });
      expect(sendRide.mock.calls[0]?.[0]).not.toHaveProperty('segmentId');
      for (const [sent] of sendRide.mock.calls)
        expect(RideSnapshotSchema.parse(sent)).toEqual(sent);
    },
  );

  it('passes each outgoing snapshot through RideSnapshotSchema.parse', () => {
    const { sync, sendRide, at } = setup();
    const parse = vi.spyOn(RideSnapshotSchema, 'parse');
    try {
      sync.tick(ride(), false);
      at(4000);
      sync.tick(ride(), false);
      expect(sendRide).toHaveBeenCalledTimes(2);
      expect(parse).toHaveBeenCalledTimes(2);
      for (const [sent] of sendRide.mock.calls) expect(parse).toHaveBeenCalledWith(sent);
    } finally {
      parse.mockRestore();
    }
  });

  it('blocks an activity change at 100 ms and sends it at 250 ms', () => {
    const { sync, sendRide, at } = setup();
    sync.tick(ride(), false, { activity: 'riding' });
    at(1100);
    sync.tick(ride(), false, { activity: 'eating' });
    expect(sendRide).toHaveBeenCalledTimes(1);
    at(1250);
    sync.tick(ride(), false, { activity: 'eating' });
    expect(sendRide).toHaveBeenCalledTimes(2);
    expect(sendRide).toHaveBeenNthCalledWith(2, {
      userId: self,
      seq: 1,
      ...motion,
      activity: 'eating',
    });
  });

  it('preserves received network, world and sleeping activity fields after sampling', () => {
    const { sync, receive, at } = setup();
    const fields = {
      segmentId: 'branch',
      dir: -1 as const,
      x: 10,
      y: -20,
      headingRad: 1,
      activity: 'sleeping' as const,
    };
    receive(packet(fields));
    at(1000 + SYNC_INTERP_DELAY_MS + 100);
    expect(sync.friends()).toEqual([
      { userId: lan, nickname: 'Lan', motion: { ...motion, ...fields } },
    ]);
  });
});

describe('GroupRideSync E5 crash motion acceptance', () => {
  it('preserves crash activity and tier after sampling', () => {
    const { sync, receive, at } = setup();
    receive(packet({ activity: 'crash', crashTier: 'heavy' }));
    at(1000 + SYNC_INTERP_DELAY_MS + 100);
    expect(sync.friends()).toEqual([
      {
        userId: lan,
        nickname: 'Lan',
        motion: { ...motion, activity: 'crash', crashTier: 'heavy' },
      },
    ]);
  });
});

describe('GroupRideSync E5 network warning acceptance', () => {
  it('returns no warning before setNetwork or before the first tick', () => {
    const { sync, receive } = setup();
    receive(packet({ segmentId: 'branch', dir: 1, distM: 2500 }));
    expect(sync.networkWarnings()).toEqual([]);
    sync.setNetwork(network, origin);
    expect(sync.networkWarnings()).toEqual([]);
  });

  it('branch gap = (9000 - 5000) + 2500 = 6500 m', () => {
    const { sync, receive, at } = setup();
    sync.setNetwork(network, origin);
    sync.tick(ride({ segmentId: 'main', dir: 1, distM: 9000 }), false);
    receive(packet({ segmentId: 'branch', dir: 1, distM: 2500 }));
    at(1000 + SYNC_INTERP_DELAY_MS + 100);
    const warnings = sync.networkWarnings();
    expect(warnings).toEqual([
      { userId: lan, nickname: 'Lan', behindM: expect.closeTo(6500, 0), self: false },
    ]);
    expect(warnings[0]?.behindM).toBeCloseTo(6500, 0);
  });

  it('uses interpolated branch distance: (2000 + 3000) / 2 = 2500, gap = 9000 - 5000 + 2500 = 6500 m', () => {
    const { sync, receive, at } = setup();
    sync.setNetwork(network, origin);
    sync.tick(ride({ segmentId: 'main', dir: 1, distM: 9000 }), false);
    receive(packet({ segmentId: 'branch', dir: 1, distM: 2000 }));
    at(1400);
    receive(packet({ seq: 1, segmentId: 'branch', dir: 1, distM: 3000 }));
    // Delayed time 1200 lies halfway between receipt times 1000 and 1400.
    at(1200 + SYNC_INTERP_DELAY_MS);
    expect(sync.networkWarnings()).toEqual([
      { userId: lan, nickname: 'Lan', behindM: 6500, self: false },
    ]);
  });

  it('legacy friend uses origin main: 9000 - 6000 = 3000 m', () => {
    const { sync, receive } = setup();
    sync.setNetwork(network, origin);
    sync.tick(ride({ segmentId: 'main', dir: 1, distM: 9000 }), false);
    receive(packet({ distM: 6000 }));
    expect(sync.networkWarnings()).toEqual([
      { userId: lan, nickname: 'Lan', behindM: 3000, self: false },
    ]);
  });

  it('legacy self uses origin main: 9000 - 6000 = 3000 m', () => {
    const { sync, receive } = setup();
    sync.setNetwork(network, origin);
    sync.tick(ride({ distM: 9000 }), false);
    receive(packet({ segmentId: 'main', dir: 1, distM: 6000 }));
    expect(sync.networkWarnings()).toEqual([
      { userId: lan, nickname: 'Lan', behindM: 3000, self: false },
    ]);
  });

  it('branch leader leaves self behind: (5000 - 4000) + 2500 = 3500 m', () => {
    const { sync, receive } = setup();
    sync.setNetwork(network, origin);
    sync.tick(ride({ segmentId: 'main', dir: 1, distM: 4000 }), false);
    receive(packet({ segmentId: 'branch', dir: 1, distM: 2500 }));
    const warnings = sync.networkWarnings();
    expect(warnings).toEqual([
      { userId: self, nickname: 'Minh', behindM: expect.closeTo(3500, 0), self: true },
    ]);
    expect(warnings[0]?.behindM).toBeCloseTo(3500, 0);
  });

  it('orders self first, then members: 9000 - 4000 = 5000, 9000 - 6000 = 3000, 9000 - 6500 = 2500 m', () => {
    const { sync, receive, update } = setup();
    update({ members: [other, friend, me, { ...other, userId: stranger, nickname: 'An' }] });
    sync.setNetwork(network, origin);
    sync.tick(ride({ segmentId: 'main', dir: 1, distM: 4000 }), false);
    receive(packet({ userId: hoa, segmentId: 'main', dir: 1, distM: 6000 }));
    receive(packet({ segmentId: 'main', dir: 1, distM: 6500 }));
    receive(packet({ userId: stranger, segmentId: 'main', dir: 1, distM: 9000 }));
    expect(sync.networkWarnings()).toEqual([
      { userId: self, nickname: 'Minh', behindM: 5000, self: true },
      { userId: hoa, nickname: 'Hoa', behindM: 3000, self: false },
      { userId: lan, nickname: 'Lan', behindM: 2500, self: false },
    ]);
  });

  it('retains hysteresis: 9000 - 6900 = 2100, 9000 - 7100 = 1900, 9000 - 7300 = 1700 m', () => {
    const { sync, receive, at } = setup();
    sync.setNetwork(network, origin);
    sync.tick(ride({ segmentId: 'main', dir: 1, distM: 9000 }), false);
    for (const [seq, distM, gap] of [
      [0, 6900, 2100],
      [1, 7100, 1900],
      [2, 7300, 1700],
    ] as const) {
      const receivedAt = 1000 + seq * 500;
      at(receivedAt);
      receive(packet({ seq, segmentId: 'main', dir: 1, distM }));
      at(receivedAt + SYNC_INTERP_DELAY_MS + 1);
      expect(sync.networkWarnings()).toEqual(
        gap === 1700 ? [] : [{ userId: lan, nickname: 'Lan', behindM: gap, self: false }],
      );
    }
  });

  it('uses rate-limited self position: (9010 - 5000) + 2500 = 6510 m after 50 ms', () => {
    const { sync, receive, sendRide, at } = setup();
    sync.setNetwork(network, origin);
    sync.tick(ride({ segmentId: 'main', dir: 1, distM: 9000 }), false);
    receive(packet({ segmentId: 'branch', dir: 1, distM: 2500 }));
    at(1050);
    sync.tick(ride({ segmentId: 'main', dir: 1, distM: 9010 }), false);
    expect(sendRide).toHaveBeenCalledTimes(1);
    expect(sync.networkWarnings()).toEqual([
      { userId: lan, nickname: 'Lan', behindM: 6510, self: false },
    ]);
  });

  it('ignores nowhere segment and preserves valid friend: 9000 - 6000 = 3000 m', () => {
    const { sync, receive, update } = setup();
    update({ members: [me, friend, other] });
    sync.setNetwork(network, origin);
    sync.tick(ride({ segmentId: 'main', dir: 1, distM: 9000 }), false);
    receive(packet({ segmentId: 'nowhere', dir: 1 }));
    receive(packet({ userId: hoa, segmentId: 'main', dir: 1, distM: 6000 }));
    expect(sync.networkWarnings()).toEqual([
      { userId: hoa, nickname: 'Hoa', behindM: 3000, self: false },
    ]);
  });
});

describe('GroupRideSync E5 friend event acceptance', () => {
  it.each(['riding', undefined] as const)(
    'emits light crash after previous activity %s, then drains once',
    (activity) => {
      const { sync, receive } = setup();
      receive(packet(activity === undefined ? {} : { activity }));
      receive(packet({ seq: 1, activity: 'crash', crashTier: 'light' }));
      expect(sync.drainFriendEvents()).toEqual([
        { userId: lan, nickname: 'Lan', activity: 'crash', crashTier: 'light' },
      ]);
      expect(sync.drainFriendEvents()).toEqual([]);
    },
  );

  it('does not repeat crash events for duplicate seq or a newer crash sample', () => {
    const { sync, receive } = setup();
    receive(packet({ activity: 'riding' }));
    receive(packet({ seq: 1, activity: 'crash', crashTier: 'light' }));
    expect(sync.drainFriendEvents()).toEqual([
      { userId: lan, nickname: 'Lan', activity: 'crash', crashTier: 'light' },
    ]);
    receive(packet({ seq: 1, activity: 'crash', crashTier: 'light' }));
    receive(packet({ seq: 2, activity: 'crash', crashTier: 'heavy' }));
    expect(sync.drainFriendEvents()).toEqual([]);
  });

  it('emits rescue after crash without a crashTier key', () => {
    const { sync, receive } = setup();
    receive(packet({ activity: 'crash', crashTier: 'heavy' }));
    receive(packet({ seq: 1, activity: 'rescue' }));
    expect(sync.drainFriendEvents()).toEqual([
      { userId: lan, nickname: 'Lan', activity: 'rescue' },
    ]);
  });

  it('queues crash then rescue in receipt order before draining', () => {
    const { sync, receive } = setup();
    receive(packet({ activity: 'riding' }));
    receive(packet({ seq: 1, activity: 'crash', crashTier: 'light' }));
    receive(packet({ seq: 2, activity: 'rescue' }));
    expect(sync.drainFriendEvents()).toEqual([
      { userId: lan, nickname: 'Lan', activity: 'crash', crashTier: 'light' },
      { userId: lan, nickname: 'Lan', activity: 'rescue' },
    ]);
  });

  it.each(['crash', 'rescue'] as const)('does not emit for first sample already %s', (activity) => {
    const { sync, receive } = setup();
    receive(packet({ activity, ...(activity === 'crash' ? { crashTier: 'light' as const } : {}) }));
    expect(sync.drainFriendEvents()).toEqual([]);
  });

  it('ignores late crash seq 1 after newer riding seq 2, but accepts crash seq 3', () => {
    const { sync, receive, at } = setup();
    receive(packet({ seq: 2, activity: 'riding' }));
    at(1100);
    receive(packet({ seq: 1, activity: 'crash', crashTier: 'heavy' }));
    expect(sync.drainFriendEvents()).toEqual([]);
    receive(packet({ seq: 3, activity: 'crash', crashTier: 'light' }));
    expect(sync.drainFriendEvents()).toEqual([
      { userId: lan, nickname: 'Lan', activity: 'crash', crashTier: 'light' },
    ]);
  });

  it.each([self, stranger])('ignores riding to crash for non-friend sender %s', (userId) => {
    const { sync, receive } = setup();
    receive(packet({ userId, activity: 'riding' }));
    receive(packet({ userId, seq: 1, activity: 'crash', crashTier: 'light' }));
    expect(sync.drainFriendEvents()).toEqual([]);
  });

  it('ignores invalid crash packets and still emits for the next valid crash', () => {
    const { sync, receive } = setup();
    receive(packet({ activity: 'riding' }));
    receive({ ...packet({ seq: 1, activity: 'crash' }), crashTier: 'invalid' });
    expect(sync.drainFriendEvents()).toEqual([]);
    receive(packet({ seq: 2, activity: 'crash', crashTier: 'light' }));
    expect(sync.drainFriendEvents()).toEqual([
      { userId: lan, nickname: 'Lan', activity: 'crash', crashTier: 'light' },
    ]);
  });

  it('does not emit for eating to riding', () => {
    const { sync, receive } = setup();
    receive(packet({ activity: 'eating' }));
    receive(packet({ seq: 1, activity: 'riding' }));
    expect(sync.drainFriendEvents()).toEqual([]);
  });

  it('keeps newest 20 of 25 crash transitions: 25 - 20 = 5 oldest dropped, starting heavy', () => {
    const { sync, receive, at } = setup();
    receive(packet({ activity: 'riding' }));
    for (let index = 0; index < 25; index++) {
      at(1001 + index * 2);
      receive(
        packet({
          seq: index * 2 + 1,
          activity: 'crash',
          crashTier: index % 2 === 0 ? 'light' : 'heavy',
        }),
      );
      at(1002 + index * 2);
      receive(packet({ seq: index * 2 + 2, activity: 'riding' }));
    }
    // Crash indices 5..24 remain: heavy, light repeated ten times.
    const tiers = [
      'heavy',
      'light',
      'heavy',
      'light',
      'heavy',
      'light',
      'heavy',
      'light',
      'heavy',
      'light',
      'heavy',
      'light',
      'heavy',
      'light',
      'heavy',
      'light',
      'heavy',
      'light',
      'heavy',
      'light',
    ];
    expect(sync.drainFriendEvents()).toEqual(
      tiers.map((crashTier) => ({ userId: lan, nickname: 'Lan', activity: 'crash', crashTier })),
    );
    expect(sync.drainFriendEvents()).toEqual([]);
  });

  it('removes departed Lan events while preserving Hoa events', () => {
    const { sync, receive, update } = setup();
    update({ members: [me, friend, other] });
    for (const userId of [lan, hoa]) {
      receive(packet({ userId, activity: 'riding' }));
      receive(packet({ userId, seq: 1, activity: 'crash', crashTier: 'light' }));
    }
    update({ members: [me, other] });
    expect(sync.drainFriendEvents()).toEqual([
      { userId: hoa, nickname: 'Hoa', activity: 'crash', crashTier: 'light' },
    ]);
    update({ members: [me, friend, other] });
    expect(sync.drainFriendEvents()).toEqual([]);
  });

  it('clears warnings and queued events on dispose and ignores later input', () => {
    const { sync, receive, onRide, update } = setup();
    sync.setNetwork(network, origin);
    sync.tick(ride({ segmentId: 'main', dir: 1, distM: 9000 }), false);
    receive(packet({ segmentId: 'branch', dir: 1, distM: 2500, activity: 'riding' }));
    receive(
      packet({
        seq: 1,
        segmentId: 'branch',
        dir: 1,
        distM: 2500,
        activity: 'crash',
        crashTier: 'light',
      }),
    );
    const listener = onRide.mock.calls[0]?.[0];
    if (!listener) throw new Error('Constructor must register onRide');
    sync.dispose();
    listener(packet({ seq: 2, activity: 'rescue' }));
    update({ members: [me] });
    sync.tick(ride(), false);
    expect(sync.networkWarnings()).toEqual([]);
    expect(sync.drainFriendEvents()).toEqual([]);
  });
});
