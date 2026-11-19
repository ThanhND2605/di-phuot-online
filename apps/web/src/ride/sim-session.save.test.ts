import { afterEach, expect, it, vi } from 'vitest';
import {
  bikes,
  defaultMotorbike,
  difficulties,
  economy,
  eventDefs,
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
import type { DifficultyParams, RideState, Route, SaveGame } from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';
import * as weather from '../lib/weather';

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
function setup(
  query = '',
  difficulty: DifficultyParams = { ...difficulties.phuot, failuresEnabled: false },
) {
  const ride: RideState = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
  const write = vi.fn<(save: SaveGame) => boolean>(() => true);
  const session = new SimSession(
    defaultMotorbike,
    { ...difficulties, phuot: difficulty },
    new URLSearchParams(query),
    ride,
    { economy, haGiangPois: { ...route, routeId: route.id, pois: [] } },
    route,
    { write },
  );
  return { session, ride, write };
}
function start(session: SimSession, bikeId = 'wave') {
  const result = finalizePrep({
    difficulty: difficulties.phuot,
    seed: session.seed,
    startWeekday: 6,
    bike: bikes.find((bike) => bike.id === bikeId)!,
    maintain: [],
    inventory: { water: 2, camera: 1 },
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!result.ok) throw new Error(result.reason);
  session.startPrepared(result, { bikeId });
  session.difficulty.failuresEnabled = false;
}
function drive(session: SimSession, dtS: number, distM = 0) {
  const prev: RideState = {
    distM: useGameStore.getState()!.km * 1000,
    lateralM: 0,
    speedMps: 10,
    leanRad: 0,
  };
  session.commit(prev, { ...prev, distM }, dtS, 0, 0);
}
afterEach(() => {
  useGameStore.setState(null, true);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('starts with a trip identity, saves once, and round trips every persisted field', () => {
  const { session, write } = setup();
  expect(session.saveNow()).toBe(false);
  expect(write).not.toHaveBeenCalled();
  expect(session.tripId).toBe('');
  start(session, 'xr150');
  expect(session.persistent).toBe(true);
  expect(session.tripId).not.toBe('');
  expect(write).toHaveBeenCalledTimes(1);
  const save = session.toSave(123456);
  save.sim = { ...save.sim, clockMin: 500, fuelL: 2, odometerM: 1234, faults: ['flatTyre'] };
  save.ride = { distM: 1234, lateralM: -1.5 };
  save.eventState = { rngSeed: 42, lastEventM: 1200, counts: { 'test-event': 2 }, fogSeen: true };
  save.stats = { startClockMin: 360, breakdowns: 3, playS: 67, finished: false };
  expect(parseSave(serializeSave(save))).toEqual({ ok: true, save });
  const restored = setup();
  restored.ride.speedMps = 12;
  expect(restored.session.resume(save)).toBe('success');
  expect(restored.session.state).toEqual(save.sim);
  expect(restored.session.inventory).toEqual({ water: 2, camera: 1 });
  expect(restored.session.difficulty).toEqual(
    effectiveDifficulty(
      { ...difficulties.phuot, failuresEnabled: false },
      bikes.find((bike) => bike.id === 'xr150')!,
    ),
  );
  expect(restored.session.eventState).toEqual(save.eventState);
  expect(restored.ride).toEqual({ distM: 1234, lateralM: -1.5, speedMps: 0, leanRad: 0 });
  expect(restored.session.stats).toEqual(save.stats);
  expect(restored.session.tripId).toBe(session.tripId);
  expect(restored.session.limits).toEqual(rideLimits(save.sim));
  expect(restored.session.params).toEqual(
    applyRideLimits(bikes.find((bike) => bike.id === 'xr150')!.params, rideLimits(save.sim)),
  );
  expect(restored.session.toSave(123456)).toEqual(save);
  expect(restored.write).not.toHaveBeenCalled();
  expect(restored.session.resume(save)).toBe('unavailable');
  restored.session.state.bike.tyre = 0;
  expect(save.sim.bike.tyre).not.toBe(0);
});

it('rejects unknown bikes and completed saves without changing preparation state', () => {
  const source = setup();
  start(source.session);
  const save = source.session.toSave();
  const { session, ride, write } = setup();
  const state = structuredClone(session.state);
  expect(session.resume({ ...save, bikeId: 'missing-bike' })).toBe('unavailable');
  expect(session.resume({ ...save, stats: { ...save.stats, finished: true } })).toBe('unavailable');
  expect(session.state).toEqual(state);
  expect(session.preparing).toBe(true);
  expect(session.tripId).toBe('');
  expect(ride.distM).toBe(0);
  expect(write).not.toHaveBeenCalled();
});

it.each(['km', 'fuel', 'difficulty', 'seed', 'fly', 'event', 'hour', 'weather', 'skipPrep'])(
  'disables persistence for any value of %s',
  (key) => {
    const { session, write } = setup(`${key}=&skipPrep=0`);
    start(session);
    drive(session, 30);
    drive(session, 1, route.lengthM);
    session.saveNow();
    expect(session.persistent).toBe(false);
    expect(session.finished).toBe(true);
    expect(write).not.toHaveBeenCalled();
  },
);

it('autosaves after 30 accumulated unpaused seconds and after closing a menu', () => {
  const { session, write } = setup();
  start(session);
  drive(session, 29);
  expect(write).toHaveBeenCalledTimes(1);
  session.toggleBackpack();
  drive(session, 100);
  session.toggleBackpack();
  expect(session.stats.playS).toBe(29);
  drive(session, 1);
  expect(write).toHaveBeenCalledTimes(2);
  expect(session.stats.playS).toBe(30);
  session.openMenu(route.stops[0]!);
  session.closeMenu();
  expect(write).toHaveBeenCalledTimes(3);
});

it('saves fast travel and overnight without adding play time', () => {
  const { session, write } = setup();
  start(session);
  session.openMenu(route.stops[0]!);
  expect(session.fastTravel()).toBe('success');
  expect(write).toHaveBeenCalledTimes(2);
  expect(session.toSave().ride.distM).toBe(1000);
  session.menu = {
    id: 'lodging',
    osmId: 'node/1',
    kind: 'lodging',
    name: 'Stay',
    distM: 1000,
    lat: 0,
    lon: 0,
    offsetM: 0,
  };
  expect(session.stayOvernight()).toBe('success');
  expect(write).toHaveBeenCalledTimes(3);
  expect(session.stats.playS).toBe(0);
});

it('restores event order, drops removed ids, caps the queue and saves after a choice', () => {
  const { session } = setup();
  start(session);
  const save = session.toSave();
  const faultEvent = eventDefs.find(
    (event) => event.trigger.kind === 'fault' && event.trigger.fault === 'flatTyre',
  )!;
  save.sim.faults = ['flatTyre'];
  save.pendingEventIds = [
    'removed-event',
    faultEvent.id,
    ...Array<string>(9).fill(eventDefs[0]!.id),
  ];
  const target = setup();
  expect(target.session.resume(save)).toBe('success');
  expect(target.session.event?.id).toBe(faultEvent.id);
  expect(target.session.toSave().pendingEventIds).toEqual([
    faultEvent.id,
    ...Array<string>(9).fill(eventDefs[0]!.id),
  ]);
  const choice = faultEvent.choices.find((entry) => !entry.requires?.length)!;
  expect(target.session.choose(choice.id)).toBe('success');
  expect(target.write).toHaveBeenCalledTimes(1);
  expect(target.write.mock.calls[0]![0].pendingEventIds[0]).toBe(eventDefs[0]!.id);
});

it('counts new breakdowns in commit and adds exactly its driving time', () => {
  const { session } = setup();
  start(session);
  session.difficulty = { ...session.difficulty, failuresEnabled: true, failureMul: 1_000_000 };
  drive(session, 2, 10);
  expect(session.state.faults.length).toBeGreaterThan(0);
  expect(session.stats.breakdowns).toBe(session.state.faults.length);
  expect(session.stats.playS).toBe(2);
  drive(session, 5, 20);
  expect(session.stats.playS).toBe(2);
});

it('finishes once, saves once even at the autosave boundary, and ignores later commits', () => {
  const { session, write } = setup();
  start(session);
  // A nearby final step avoids unrelated random events over a long jump.
  const prev: RideState = { distM: 9999, lateralM: 0, speedMps: 10, leanRad: 0 };
  session.commit(prev, { ...prev, distM: 10000 }, 30, 0, 0);
  expect(session.finished).toBe(true);
  expect(session.paused).toBe(true);
  expect(session.stats.finished).toBe(true);
  expect(write).toHaveBeenCalledTimes(2);
  expect(write.mock.calls[1]![0].stats.finished).toBe(true);
  const before = session.toSave(42);
  session.commit(prev, { ...prev, distM: 10001 }, 10, 0, 0);
  expect(session.toSave(42)).toEqual(before);
  expect(write).toHaveBeenCalledTimes(2);
});

it('reports the last write result and recovers after a storage failure', () => {
  const { session, write } = setup();
  write.mockReturnValue(false);
  start(session);
  expect(session.saveFailed).toBe(true);
  write.mockReturnValue(true);
  expect(session.saveNow()).toBe(true);
  expect(session.saveFailed).toBe(false);
});

it('uses a fallback trip id when randomUUID is unavailable', () => {
  vi.stubGlobal('crypto', undefined);
  const { session } = setup();
  start(session);
  expect(session.tripId).toMatch(/^trip-/);
});

it('reloads real weather on resume and falls back when it is unavailable', async () => {
  const fetch = vi.spyOn(weather, 'fetchWeather').mockResolvedValue(null);
  const source = setup();
  start(source.session);
  const save = { ...source.session.toSave(), realWeather: true };
  const { session } = setup();
  expect(session.resume(save)).toBe('success');
  expect(session.weatherStatus).toBe('loading');
  expect(fetch).toHaveBeenCalledTimes(1);
  await Promise.resolve();
  expect(session.weatherStatus).toBe('fallback');
  expect(session.toSave().realWeather).toBe(true);
});

it('finishes a dev trip near the route end without writing a save', () => {
  const finishRoute: Route = {
    ...route,
    lengthM: 165625.8,
    points: [0, 165625.8].map((distM) => ({ distM, x: distM, y: 0, elevM: 0, lat: 0, lon: 0 })),
  };
  const ride: RideState = { distM: 165500, lateralM: 0, speedMps: 10, leanRad: 0 };
  const write = vi.fn<(save: SaveGame) => boolean>(() => true);
  const session = new SimSession(
    defaultMotorbike,
    { ...difficulties, phuot: { ...difficulties.phuot, failuresEnabled: false } },
    new URLSearchParams('km=165.5'),
    ride,
    { economy, haGiangPois: { ...finishRoute, routeId: finishRoute.id, pois: [] } },
    finishRoute,
    { write },
  );
  expect(session.persistent).toBe(false);
  expect(session.preparing).toBe(false);
  expect(session.finished).toBe(false);
  session.commit(ride, { ...ride, distM: finishRoute.lengthM }, 10, 0, 0);
  expect(session.finished).toBe(true);
  expect(session.paused).toBe(true);
  expect(session.stats.finished).toBe(true);
  expect(useGameStore.getState()?.km).toBe(finishRoute.lengthM / 1000);
  expect(useGameStore.getState()?.session.finished).toBe(true);
  expect(write).not.toHaveBeenCalled();
  const before = session.toSave(42);
  session.commit(ride, { ...ride, distM: finishRoute.lengthM }, 10, 0, 0);
  expect(session.toSave(42)).toEqual(before);
  expect(write).not.toHaveBeenCalled();
});
