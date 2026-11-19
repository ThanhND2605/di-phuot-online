import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bikes,
  defaultMotorbike,
  difficulties,
  economy,
  items,
  maintenanceVnd,
  packLimits,
} from '@phuot/content';
import {
  applyRideLimits,
  effectiveDifficulty,
  finalizePrep,
  parseSave,
  rideLimits,
  serializeSave,
} from '@phuot/shared';
import type { RideState, Room, Route, SaveGame } from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

const room: Room = {
  code: 'ABC234',
  hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
  difficultyId: 'real',
  seed: 777,
  status: 'riding',
};
const route: Route = {
  schemaVersion: 1,
  id: 'test-route',
  name: 'Test',
  attribution: [],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  lengthM: 10_000,
  points: [0, 10_000].map((distM) => ({ distM, x: distM, y: 0, elevM: 0, lat: 0, lon: 0 })),
  stops: [0, 1000, 10_000].map((distM) => ({
    id: `stop-${distM}`,
    name: 'Stop',
    kind: 'rest',
    distM,
    lat: 0,
    lon: 0,
    offsetM: 0,
  })),
};

function setup(query = '') {
  const ride: RideState = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
  const write = vi.fn<(save: SaveGame) => boolean>(() => true);
  const writeGroup = vi.fn<(roomCode: string, save: SaveGame) => boolean>(() => true);
  const storage = { write, writeGroup };
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(query),
    ride,
    { economy, haGiangPois: { ...route, routeId: route.id, pois: [] } },
    route,
    storage,
  );
  return { session, ride, write, writeGroup };
}

function start(session: SimSession) {
  const result = finalizePrep({
    difficulty: session.difficulty,
    seed: session.seed,
    startWeekday: 6,
    bike: bikes.find((bike) => bike.id === 'wave')!,
    maintain: [],
    inventory: { water: 2, camera: 1 },
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!result.ok) throw new Error(result.reason);
  session.startPrepared(result, { bikeId: 'wave' });
}

function groupSnapshot(): SaveGame {
  const { session } = setup();
  expect(session.enterGroup(room)).toBe(true);
  start(session);
  const save = session.toSave(123456);
  save.sim = { ...save.sim, clockMin: 500, fuelL: 2, odometerM: 1234 };
  save.ride = { distM: 1234, lateralM: -1.5 };
  save.eventState = { rngSeed: 42, lastEventM: 1200, counts: {}, fogSeen: true };
  save.stats = { startClockMin: 360, breakdowns: 3, playS: 67, finished: false };
  expect(parseSave(serializeSave(save))).toEqual({ ok: true, save });
  return save;
}

function drive(session: SimSession, dtS: number) {
  const prev: RideState = {
    distM: useGameStore.getState()!.km * 1000,
    lateralM: -1.5,
    speedMps: 10,
    leanRad: 0,
  };
  session.commit(prev, { ...prev }, dtS, 0, 0);
}

afterEach(() => {
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
});

describe('SimSession group save acceptance', () => {
  it.each(['', 'net=local'])('saves a prepared group only through writeGroup (%s)', (query) => {
    const { session, write, writeGroup } = setup(query);
    expect(session.groupPersistent).toBe(true);
    expect(session.persistent).toBe(query === '');
    expect(session.saveNow()).toBe(false);
    expect(writeGroup).toHaveBeenCalledTimes(0);
    expect(session.enterGroup(room)).toBe(true);
    vi.spyOn(Date, 'now').mockReturnValue(123456);
    start(session);
    expect(session.preparing).toBe(false);
    expect(session.persistent).toBe(false);
    expect(writeGroup).toHaveBeenCalledTimes(1);
    expect(writeGroup).toHaveBeenCalledWith('ABC234', session.toSave(123456));
    // startPrepared saves too; measure the explicit saveNow call independently.
    writeGroup.mockClear();
    expect(session.saveNow()).toBe(true);
    const save = session.toSave(123456);
    expect(save.seed).toBe(777);
    expect(save.difficultyId).toBe('real');
    expect(writeGroup).toHaveBeenCalledTimes(1);
    expect(writeGroup).toHaveBeenCalledWith('ABC234', save);
    expect(write).toHaveBeenCalledTimes(0);
  });

  it.each(['km=1', 'seed=5&skipPrep=0'])(
    'blocks group writes for a developer URL (%s)',
    (query) => {
      const { session, write, writeGroup } = setup(query);
      expect(session.groupPersistent).toBe(false);
      if (session.preparing) {
        expect(session.enterGroup(room)).toBe(true);
        start(session);
      } else {
        expect(session.enterGroup(room)).toBe(false);
      }
      expect(session.saveNow()).toBe(false);
      expect(writeGroup).toHaveBeenCalledTimes(0);
      expect(write).toHaveBeenCalledTimes(0);
    },
  );

  it.each(['', 'net=local'])('keeps solo saves out of writeGroup (%s)', (query) => {
    const { session, write, writeGroup } = setup(query);
    vi.spyOn(Date, 'now').mockReturnValue(123456);
    start(session);
    expect(session.group).toBeUndefined();
    expect(session.persistent).toBe(query === '');
    expect(session.saveNow()).toBe(query === '');
    expect(write).toHaveBeenCalledTimes(query === '' ? 2 : 0);
    if (query === '') expect(write).toHaveBeenCalledWith(session.toSave(123456));
    expect(writeGroup).toHaveBeenCalledTimes(0);
  });

  it.each(['', 'net=local'])('resumes every saved field into the matching group (%s)', (query) => {
    const save = groupSnapshot();
    const { session, ride, write, writeGroup } = setup(query);
    ride.speedMps = 12;
    expect(session.preparing).toBe(true);
    expect(session.resumeGroup(room, save)).toBe('success');
    expect(session.group).toEqual({ code: 'ABC234', difficultyId: 'real', seed: 777 });
    expect(session.seed).toBe(777);
    expect(session.state).toEqual(save.sim);
    expect(session.inventory).toEqual(save.inventory);
    expect(session.eventState).toEqual(save.eventState);
    expect(session.stats).toEqual(save.stats);
    expect(session.tripId).toBe(save.tripId);
    expect(ride).toEqual({ ...save.ride, speedMps: 0, leanRad: 0 });
    const bike = bikes.find((entry) => entry.id === save.bikeId)!;
    expect(session.difficulty).toEqual(effectiveDifficulty(difficulties.real, bike));
    expect(session.limits).toEqual(rideLimits(save.sim));
    expect(session.params).toEqual(applyRideLimits(bike.params, rideLimits(save.sim)));
    expect(session.toSave(123456)).toEqual(save);
    expect(session.preparing).toBe(false);
    expect(session.persistent).toBe(false);
    expect(session.groupPersistent).toBe(true);
    expect(write).toHaveBeenCalledTimes(0);
    expect(writeGroup).toHaveBeenCalledTimes(0);
    session.state.bike.tyre = 0;
    expect(save.sim.bike.tyre).not.toBe(0);
  });

  it.each([
    'seed mismatch',
    'difficulty mismatch',
    'finished',
    'unknown bike',
    'already started',
    'developer URL',
  ])('refuses resumeGroup without changing the group or seed: %s', (reason) => {
    let save = groupSnapshot();
    if (reason === 'seed mismatch') save = { ...save, seed: 778 };
    if (reason === 'difficulty mismatch') save = { ...save, difficultyId: 'phuot' };
    if (reason === 'finished') save = { ...save, stats: { ...save.stats, finished: true } };
    if (reason === 'unknown bike') save = { ...save, bikeId: 'missing-bike' };
    const { session, write, writeGroup } = setup(reason === 'developer URL' ? 'km=1' : '');
    if (reason === 'already started') {
      expect(session.enterGroup({ ...room, code: 'DEF234', seed: 888 })).toBe(true);
      start(session);
    }
    const before = {
      group: session.group,
      seed: session.seed,
      preparing: session.preparing,
      state: structuredClone(session.state),
    };
    write.mockClear();
    writeGroup.mockClear();
    expect(session.resumeGroup(room, save)).toBe('unavailable');
    expect(session.group).toEqual(before.group);
    expect(session.seed).toBe(before.seed);
    expect(session.preparing).toBe(before.preparing);
    expect(session.state).toEqual(before.state);
    expect(write).toHaveBeenCalledTimes(0);
    expect(writeGroup).toHaveBeenCalledTimes(0);
  });

  it('autosaves a resumed group after 30 accumulated unpaused driving seconds', () => {
    const save = groupSnapshot();
    const { session, write, writeGroup } = setup();
    expect(session.resumeGroup(room, save)).toBe('success');
    session.difficulty = { ...session.difficulty, failuresEnabled: false };
    vi.spyOn(Date, 'now').mockReturnValue(123456);
    expect(session.saveNow()).toBe(true);
    expect(writeGroup).toHaveBeenCalledTimes(1);
    drive(session, 29);
    expect(writeGroup).toHaveBeenCalledTimes(1);
    session.toggleBackpack();
    drive(session, 100);
    session.toggleBackpack();
    expect(session.stats.playS).toBe(save.stats.playS + 29);
    expect(writeGroup).toHaveBeenCalledTimes(1);
    drive(session, 1);
    expect(session.stats.playS).toBe(save.stats.playS + 30);
    expect(writeGroup).toHaveBeenCalledTimes(2);
    expect(writeGroup).toHaveBeenLastCalledWith('ABC234', session.toSave(123456));
    expect(write).toHaveBeenCalledTimes(0);
  });
});
