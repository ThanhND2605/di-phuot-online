import { describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { haGiangNetwork, haGiangTrip } from '@phuot/content';
import { tripProgressM, type NetPos, type RideSnapshot } from '@phuot/shared';
import { GroupRideSync } from './group-ride-sync';
import type { RoomStoreState } from './room-store';

const self = '00000000-0000-4000-8000-000000000001';
const peer = '00000000-0000-4000-8000-000000000002';
const origin: NetPos = { segmentId: haGiangTrip.mainSegmentId, distM: 0, dir: 1 };
const closing = haGiangNetwork.junctions.find((junction) =>
  haGiangTrip.progressExcludedJunctionIds.includes(junction.id),
);
if (closing === undefined) throw new Error('Missing closing junction');
const mainEnd = closing.attachments.find((point) => point.segmentId === haGiangTrip.mainSegmentId);
const loopEnd = closing.attachments.find((point) => point.segmentId === haGiangTrip.loopSegmentId);
if (mainEnd === undefined || loopEnd === undefined) throw new Error('Missing closing attachments');
const returnPos = { ...origin, distM: mainEnd.distM / 2, dir: -1 as const };
const loopPos = {
  segmentId: haGiangTrip.loopSegmentId,
  distM: loopEnd.distM - 3000,
  dir: 1 as const,
};
const motion = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
const progress = (pos: NetPos, loopVisited = false) =>
  tripProgressM(haGiangNetwork, haGiangTrip, pos, loopVisited);

function setup() {
  let now = 1000;
  const listeners = new Set<(payload: unknown) => void>();
  const sendRide = vi.fn<RoomStoreState['sendRide']>().mockResolvedValue(true);
  const store = createStore<RoomStoreState>(() => ({
    status: 'started',
    userId: self,
    room: undefined,
    members: [
      { userId: self, nickname: 'Minh', joinedAt: 0, isHost: true },
      { userId: peer, nickname: 'Lan', joinedAt: 1, isHost: false },
    ],
    hostLeft: false,
    error: undefined,
    create: vi.fn<RoomStoreState['create']>(),
    join: vi.fn<RoomStoreState['join']>(),
    rejoin: vi.fn<RoomStoreState['rejoin']>(),
    start: vi.fn<RoomStoreState['start']>(),
    leave: vi.fn<RoomStoreState['leave']>(),
    sendRide,
    onRide: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  }));
  const sync = new GroupRideSync(store, self, () => now);
  return {
    sync,
    sendRide,
    at: (atMs: number) => {
      now = atMs;
    },
    receive: (snapshot: RideSnapshot) => {
      for (const listener of listeners) listener(snapshot);
    },
  };
}

function configure(sync: GroupRideSync) {
  sync.setNetwork(haGiangNetwork, origin, progress);
}

describe('GroupRideSync return-leg packets and leader', () => {
  it('broadcasts flag-only changes after 200 ms and suppresses unchanged frames', () => {
    const { sync, sendRide, at } = setup();
    configure(sync);
    const state = { ...motion, ...returnPos };
    sync.tick(state, false, undefined, false);
    expect(sendRide).toHaveBeenLastCalledWith(
      expect.objectContaining({ seq: 0, loopVisited: false }),
    );
    at(1199);
    sync.tick(state, false, undefined, true);
    expect(sendRide).toHaveBeenCalledTimes(1);
    at(1200);
    sync.tick(state, false, undefined, true);
    expect(sendRide).toHaveBeenLastCalledWith(
      expect.objectContaining({ seq: 1, loopVisited: true }),
    );
    at(1400);
    sync.tick(state, false, undefined, true);
    expect(sendRide).toHaveBeenCalledTimes(2);
    at(1600);
    sync.tick(state, false, undefined, false);
    expect(sendRide).toHaveBeenLastCalledWith(
      expect.objectContaining({ seq: 2, loopVisited: false }),
    );
    sync.dispose();
  });

  it('omits loopVisited without a configured network', () => {
    const { sync, sendRide } = setup();
    sync.tick(motion, false, undefined, true);
    const call = sendRide.mock.calls[0];
    if (call === undefined) throw new Error('Missing sent snapshot');
    expect(Object.hasOwn(call[0], 'loopVisited')).toBe(false);
    sync.dispose();
  });

  it.each([true, false, undefined])('ranks a returning peer with loopVisited=%s', (loopVisited) => {
    const { sync, receive } = setup();
    configure(sync);
    sync.tick({ ...motion, ...loopPos }, false, undefined, true);
    receive({
      userId: peer,
      seq: 0,
      ...motion,
      ...returnPos,
      ...(loopVisited === undefined ? {} : { loopVisited }),
    });
    const gap = mainEnd.distM - returnPos.distM + loopEnd.distM - loopPos.distM;
    const warnings = sync.networkWarnings();
    expect(warnings).toEqual([
      loopVisited === true
        ? { userId: self, nickname: 'Minh', behindM: expect.closeTo(gap, 6), self: true }
        : { userId: peer, nickname: 'Lan', behindM: expect.closeTo(gap, 6), self: false },
    ]);
    sync.dispose();
  });

  it('uses a local flag change for warnings even before its rate-limited broadcast', () => {
    const { sync, receive, at, sendRide } = setup();
    configure(sync);
    const state = { ...motion, ...returnPos };
    sync.tick(state, false, undefined, false);
    receive({ userId: peer, seq: 0, ...motion, ...loopPos });
    expect(sync.networkWarnings().map(({ userId }) => userId)).toEqual([self]);
    at(1001);
    sync.tick(state, false, undefined, true);
    expect(sendRide).toHaveBeenCalledTimes(1);
    expect(sync.networkWarnings().map(({ userId }) => userId)).toEqual([peer]);
    sync.dispose();
  });
});
