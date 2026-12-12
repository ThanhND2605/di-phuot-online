import { describe, expect, it, vi } from 'vitest';
import type { StoreApi } from 'zustand/vanilla';
import type { CharacterLook, LobbyMember, RideMotion, RideSnapshot } from '@phuot/shared';
import { GroupRideSync } from './group-ride-sync';
import type { RoomStoreState } from './room-store';

const self = '00000000-0000-4000-8000-000000000001';
const lan = '00000000-0000-4000-8000-000000000002';
const hoa = '00000000-0000-4000-8000-000000000003';
const me: LobbyMember = { userId: self, nickname: 'Minh', joinedAt: 0, isHost: true };
const friend: LobbyMember = { userId: lan, nickname: 'Lan', joinedAt: 1, isHost: false };
const other: LobbyMember = { userId: hoa, nickname: 'Hoa', joinedAt: 2, isHost: false };
const motion: RideMotion = { distM: 100, lateralM: -0.5, speedMps: 10, leanRad: 0.25 };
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

const look: CharacterLook = {
  gender: 'female',
  hairId: 'twin-buns',
  helmetId: 'half',
  shirtColor: 'pink',
  pantsColor: 'sky',
  helmetColor: 'lemon',
};
describe('friends Presence look acceptance', () => {
  it('returns member look and leaves legacy member look undefined', () => {
    const { sync, receive, update } = setup();
    try {
      update({ members: [me, { ...friend, look }, other] });
      receive(packet());
      receive(packet({ userId: hoa }));
      const friends = sync.friends();
      expect(friends).toHaveLength(2);
      const legacy = friends.find((f) => f.userId === hoa);
      const dressed = friends.find((f) => f.userId === lan);
      if (legacy === undefined || dressed === undefined) throw new Error('Missing friend');
      expect(legacy.look).toBeUndefined();
      expect(dressed.look).toEqual(look);
    } finally {
      sync.dispose();
    }
  });
  it('reads a changed member look on the next friends call without another motion packet', () => {
    const { sync, receive, update } = setup();
    try {
      update({ members: [me, { ...friend, look }] });
      receive(packet());
      const before = sync.friends()[0];
      if (before === undefined) throw new Error('Missing friend before update');
      const changed: CharacterLook = { ...look, shirtColor: 'mint' };
      update({ members: [me, { ...friend, look: changed }] });
      const after = sync.friends()[0];
      if (after === undefined) throw new Error('Missing friend after update');
      expect(after.look).toEqual(changed);
      expect(before.look).toEqual(look);
      expect(after.motion).toEqual(before.motion);
    } finally {
      sync.dispose();
    }
  });
});
