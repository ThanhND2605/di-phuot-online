import { afterEach, expect, it, vi } from 'vitest';
import {
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
  haGiangTrip,
} from '@phuot/content';
import { parseSave } from '@phuot/shared';
import type { NetRideState, SaveGame } from '@phuot/shared';
import { SimSession } from './sim-session';

const trip = haGiangTrip;
import { useGameStore } from '../state/game-store';

const lengthM = haGiangRoute.lengthM;
function position(overrides: Partial<NetRideState> = {}): NetRideState {
  return {
    segmentId: haGiangTrip.mainSegmentId,
    dir: 1,
    distM: lengthM - 10,
    odometerM: 0,
    lateralM: 0,
    speedMps: 10,
    leanRad: 0,
    ...overrides,
  };
}
function setup(withTrip = true, query = 'seed=1&weather=clear', ride = position()) {
  const write = vi.fn<(save: SaveGame) => boolean>(() => true);
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(query),
    ride,
    { economy, haGiangPois, network: haGiangNetwork, ...(withTrip ? { trip } : {}) },
    haGiangRoute,
    { write },
  );
  return { session, write, ride };
}
function move(session: SimSession, prev: NetRideState, overrides: Partial<NetRideState>) {
  const next = { ...prev, speedMps: 10, ...overrides, odometerM: prev.odometerM + 1 };
  session.commit(prev, next, 0.01, 0, 0);
  return next;
}
function arrive() {
  const result = setup();
  const end = move(result.session, result.ride, { distM: lengthM });
  return { ...result, end };
}
function resumableSave(): SaveGame {
  return { ...setup().session.toSave(42), tripId: 'trip-test' };
}
afterEach(() => {
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
});

it('pauses and stops at Meo Vac, awaiting an individual choice without finishing', () => {
  const { session, end } = arrive();
  expect(session.busChoice).toBe(true);
  expect(session.paused).toBe(true);
  expect(end.speedMps).toBe(0);
  expect(session.finished).toBe(false);
  expect(session.stats.finished).toBe(false);
  expect(useGameStore.getState()?.session.busChoice).toBe(true);
  const before = session.toSave(42);
  move(session, end, { segmentId: trip.loopSegmentId, distM: 1 });
  expect(session.toSave(42)).toEqual(before);
});

it('choosing the bus finishes, publishes the group activity and persists the result', () => {
  const { session, write, ride } = setup(true, '');
  expect(session.resume(resumableSave())).toBe('success');
  move(session, ride, { distM: lengthM });
  session.chooseBus();
  expect(session.finished).toBe(true);
  expect(session.busChoice).toBe(false);
  expect(session.stats).toMatchObject({ finished: true, finishKind: 'bus' });
  expect(session.groupActivity).toEqual({ activity: 'finished' });
  expect(write).toHaveBeenLastCalledWith(expect.objectContaining({ stats: session.stats }));
  expect(parseSave(JSON.stringify(write.mock.lastCall?.[0])).ok).toBe(true);
  expect(useGameStore.getState()?.session.finished).toBe(true);
});

it('continues across the junction without asking again, then saves entering the loop', () => {
  const { session, end } = arrive();
  session.chooseContinue();
  expect(session.busChoice).toBe(false);
  expect(session.paused).toBe(false);
  const atEnd = move(session, end, { distM: lengthM, speedMps: 1 });
  expect(session.busChoice).toBe(false);
  move(session, atEnd, { segmentId: trip.loopSegmentId, distM: 1 });
  expect(session.loopVisited).toBe(true);
  expect(session.toSave().ride.loopVisited).toBe(true);
  expect(session.finished).toBe(false);
});

it('restores loopVisited and finishes only on returning to the main-road start', () => {
  const { session } = arrive();
  session.chooseContinue();
  move(session, position({ distM: lengthM }), { segmentId: trip.loopSegmentId, distM: 1 });
  const save = { ...session.toSave(42), tripId: 'loop-trip' };
  const resumed = setup(true, '');
  expect(resumed.session.resume(save)).toBe('success');
  expect(resumed.session.loopVisited).toBe(true);
  const prev = position({ dir: -1, distM: 6 });
  move(resumed.session, prev, { distM: 5 });
  expect(resumed.session.finished).toBe(true);
  expect(resumed.session.stats).toMatchObject({ finished: true, finishKind: 'loop' });
  expect(resumed.session.groupActivity).toEqual({ activity: 'finished' });
  expect(resumed.write.mock.lastCall?.[0].stats.finishKind).toBe('loop');
});

it('does not finish backwards at the start without having visited the loop', () => {
  const prev = position({ dir: -1, distM: 6 });
  const { session } = setup(true, 'seed=1&weather=clear', prev);
  move(session, prev, { distM: 0 });
  expect(session.loopVisited).toBe(false);
  expect(session.finished).toBe(false);
  expect(session.stats.finishKind).toBeUndefined();
});

it('asks again only after retreating more than 200 metres on the main segment', () => {
  const { session, end } = arrive();
  session.chooseContinue();
  const near = move(session, end, { dir: -1, distM: lengthM - 200 });
  const back = move(session, near, { dir: 1, distM: lengthM });
  expect(session.busChoice).toBe(false);
  const away = move(session, back, { dir: -1, distM: lengthM - 201 });
  move(session, away, { dir: 1, distM: lengthM });
  expect(session.busChoice).toBe(true);
  expect(session.paused).toBe(true);
});

it('keeps automatic legacy finishing when trip content is absent', () => {
  const { session, ride } = setup(false);
  move(session, ride, { distM: lengthM });
  expect(session.finished).toBe(true);
  expect(session.stats.finished).toBe(true);
  expect(session.busChoice).toBe(false);
  expect(session.toSave().ride.loopVisited).toBeUndefined();
});

it('ignores choice API calls until the player reaches the bus choice', () => {
  const { session } = setup();
  session.chooseBus();
  session.chooseContinue();
  expect(session.finished).toBe(false);
  expect(session.paused).toBe(false);
});
