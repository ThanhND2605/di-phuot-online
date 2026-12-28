import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bikes,
  cliffRules,
  defaultMotorbike,
  difficulties,
  economy,
  eventDefs,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
  haGiangTrip,
  items,
  maintenanceVnd,
  packLimits,
} from '@phuot/content';
import { finalizePrep, parseSave, serializeSave } from '@phuot/shared';
import type {
  DifficultyId,
  FinishedTrip,
  NetRideState,
  Route,
  SaveGame,
  TripJournal,
} from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { loadTrips } from '../journal/store';
import { clearSave } from '../lib/save-storage';
import { SimSession } from './sim-session';

// Acceptance tests for T39 6.1 and 6.2, written before the code.

const route: Route = {
  schemaVersion: 1,
  id: 'test-route',
  name: 'Test',
  attribution: [],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  lengthM: 10_000,
  points: [0, 10_000].map((distM) => ({ distM, x: distM, y: 0, elevM: 0, lat: 0, lon: 0 })),
  stops: [0, 5000, 10_000].map((distM) => ({
    id: `stop-${distM}`,
    name: 'Stop',
    kind: 'rest',
    distM,
    lat: 0,
    lon: 0,
    offsetM: 0,
  })),
};
const group = { code: 'ABC234', difficultyId: 'phuot' as const, seed: 1 };

function setup(
  options: {
    query?: string;
    difficultyId?: DifficultyId;
    archive?: (trip: FinishedTrip) => boolean;
    inGroup?: boolean;
    unstarted?: boolean;
  } = {},
) {
  const calls: string[] = [];
  const archived: FinishedTrip[] = [];
  const saved: SaveGame[] = [];
  const keep = (save: SaveGame) => {
    // What the real writer does: a save that cannot be read back is a lost trip.
    saved.push(JSON.parse(serializeSave(save)) as SaveGame);
    calls.push('save');
    return true;
  };
  const difficultyId = options.difficultyId ?? 'phuot';
  const calm = { ...difficulties[difficultyId], failuresEnabled: false };
  const session = new SimSession(
    defaultMotorbike,
    { ...difficulties, [difficultyId]: calm },
    new URLSearchParams(options.query ?? ''),
    { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 },
    { economy, haGiangPois: { ...route, routeId: route.id, pois: [] } },
    route,
    {
      write: keep,
      writeGroup: (_code, save) => keep(save),
      archive: (trip) => {
        archived.push(structuredClone(trip));
        calls.push('archive');
        return options.archive ? options.archive(trip) : true;
      },
    },
  );
  if (options.inGroup) session.group = group;
  if (!options.unstarted) {
    const prepared = finalizePrep({
      difficulty: calm,
      seed: session.seed,
      startWeekday: 6,
      bike: bikes.find((bike) => bike.id === 'wave')!,
      maintain: [],
      inventory: { water: 2 },
      catalog: items,
      limits: packLimits,
      maintenancePrices: maintenanceVnd,
    });
    if (!prepared.ok) throw new Error(prepared.reason);
    session.startPrepared(prepared);
  }
  // Random stops for rain or a corn seller would pause these rides.
  session.eventState.counts = Object.fromEntries(eventDefs.map((event) => [event.id, 99]));
  let distM = 0;
  /** Rides on in 10 m steps. */
  function rideTo(target: number) {
    while (distM !== target) {
      const next = distM + Math.sign(target - distM) * Math.min(10, Math.abs(target - distM));
      const pose = { lateralM: 0, speedMps: 10, leanRad: 0 };
      session.commit({ ...pose, distM }, { ...pose, distM: next }, 0.5, 0, 0);
      distM = next;
    }
  }
  const journal = (): TripJournal | undefined => session.toSave().stats.journal;
  return { session, rideTo, journal, calls, archived, saved, from: (at: number) => (distM = at) };
}
afterEach(() => {
  useGameStore.setState(null, true);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('what is written down on the way', () => {
  it('draws the road from the start of the trip and saves it with the trip', () => {
    const { rideTo, journal, session, saved } = setup();
    rideTo(500);
    expect(journal()).toEqual({
      legs: [{ segmentId: 'test-route', fromM: 0, toM: 500 }],
      falls: 0,
    });
    session.saveNow();
    expect(saved.at(-1)!.stats.journal).toEqual(journal());
  });

  it('goes on after a reload', () => {
    const before = setup();
    before.rideTo(500);
    const save = before.session.toSave();
    const after = setup({ unstarted: true });
    expect(after.session.resume(save)).toBe('success');
    after.from(500);
    after.rideTo(1000);
    expect(after.journal()!.legs).toEqual([{ segmentId: 'test-route', fromM: 0, toM: 1000 }]);
    expect(save.stats.journal!.legs[0]!.toM).toBe(500);
  });

  it('starts from here in a trip saved before journals, without inventing the road before', () => {
    const before = setup();
    before.rideTo(500);
    const save = before.session.toSave();
    delete save.stats.journal;
    const after = setup({ unstarted: true });
    expect(after.session.resume(save)).toBe('success');
    expect(after.session.toSave(save.savedAt)).toEqual(save);
    after.from(500);
    after.rideTo(1000);
    expect(after.journal()!.legs).toEqual([{ segmentId: 'test-route', fromM: 500, toM: 1000 }]);
  });

  it('includes the road covered by fast travel', () => {
    const { session, journal, rideTo } = setup();
    rideTo(10);
    session.menu = route.stops[0]!;
    expect(session.fastTravel()).toBe('success');
    expect(journal()!.legs).toEqual([{ segmentId: 'test-route', fromM: 0, toM: 5000 }]);
  });

  it('has the fall in the save made at that moment', () => {
    const { session, rideTo, saved } = setup();
    rideTo(300);
    expect(session.crash(60)).toBe(true);
    const tier = session.activeCrash!.tier;
    expect(saved.at(-1)!.stats.journal).toMatchObject({
      falls: 1,
      worstFall: { kind: tier, segmentId: 'test-route', distM: 300 },
    });
  });

  it('does not count a crash the game refused', () => {
    const { session, rideTo, journal } = setup();
    rideTo(300);
    session.toggleBackpack();
    expect(session.crash(60)).toBe(false);
    expect(journal()!.falls).toBe(0);
  });

  it('counts a fall off the cliff as the worst', () => {
    const { session, rideTo, saved } = setup();
    rideTo(200);
    session.crash(60);
    session.endCrash();
    rideTo(400);
    const rule = cliffRules.phuot;
    expect(
      session.cliffFall({ minutes: rule.rescueMinutes, priceVnd: rule.rescuePriceVnd }),
    ).not.toBeNull();
    expect(saved.at(-1)!.stats.journal).toMatchObject({
      falls: 2,
      worstFall: { kind: 'cliff', segmentId: 'test-route', distM: 400 },
    });
  });

  it('fills the road a passenger was driven over with their own map open', () => {
    const { session, rideTo, journal, from } = setup();
    vi.spyOn(session, 'tandemRole', 'get').mockReturnValue('passenger');
    rideTo(500);
    from(7000);
    rideTo(7100);
    expect(journal()!.legs).toEqual([{ segmentId: 'test-route', fromM: 0, toM: 7100 }]);
  });

  it('counts the driver falling for the passenger too, and only for a passenger', () => {
    const { session, rideTo, journal } = setup();
    rideTo(100);
    session.partnerCrashed('heavy');
    expect(journal()!.falls).toBe(0);
    vi.spyOn(session, 'tandemRole', 'get').mockReturnValue('passenger');
    session.partnerCrashed('scrape');
    expect(journal()).toMatchObject({ falls: 1, worstFall: { kind: 'scrape', distM: 100 } });
  });
});

describe('putting a finished trip away', () => {
  it('happens at the finish, not before, and not only when the summary is closed', () => {
    const { session, rideTo, archived, saved } = setup();
    rideTo(9000);
    session.saveNow();
    expect(archived).toEqual([]);
    rideTo(10_000);
    expect(session.finished).toBe(true);
    expect(archived.length).toBeGreaterThan(0);
    expect(new Set(archived.map((trip) => trip.tripId))).toEqual(new Set([session.tripId]));
    const trip = archived.at(-1)!;
    expect(trip).toMatchObject({
      group: false,
      endedByCliff: false,
      stranded: false,
      bikeId: 'wave',
    });
    expect(trip.stats).toEqual(saved.at(-1)!.stats);
    expect(trip.stats.journal!.legs).toHaveLength(1);
    expect(trip.stats.finished).toBe(true);
  });

  it('puts a trip ended by the cliff away with that reason', () => {
    const { session, rideTo, archived } = setup({ difficultyId: 'real' });
    rideTo(400);
    // On "real" the trip ends when an already badly hurt rider falls again.
    session.state.injury = 'severe';
    const rule = cliffRules.real;
    const result = session.cliffFall({
      minutes: rule.rescueMinutes,
      priceVnd: rule.rescuePriceVnd,
    });
    expect(result?.tripOver).toBe(true);
    expect(archived.at(-1)).toMatchObject({
      endedByCliff: true,
      stats: { finished: true, journal: { falls: 1, worstFall: { kind: 'cliff' } } },
    });
  });

  it('marks a group trip', () => {
    const { rideTo, archived } = setup({ inGroup: true });
    rideTo(10_000);
    expect(archived.at(-1)).toMatchObject({ group: true });
  });

  it.each(['km', 'seed', 'skipPrep'])('leaves test rides (?%s=) out', (key) => {
    const { session, rideTo, archived } = setup({ query: `${key}=` });
    rideTo(10_000);
    expect(session.finished).toBe(true);
    expect(archived).toEqual([]);
  });

  it.each([
    ['refuses', () => false],
    [
      'throws',
      () => {
        throw new Error('disk');
      },
    ],
  ])('lets the trip end and save normally when the archive %s', (_name, archive) => {
    const { session, rideTo, saved } = setup({ archive });
    rideTo(10_000);
    expect(session.finished).toBe(true);
    expect(session.saveFailed).toBe(false);
    expect(saved.at(-1)!.stats.finished).toBe(true);
  });

  it('really reaches the device in the game itself, once per trip', () => {
    const data = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => void data.set(key, value),
        removeItem: (key: string) => void data.delete(key),
      },
    });
    // No storage given: this is how the world builds its session.
    const session = new SimSession(
      defaultMotorbike,
      difficulties,
      new URLSearchParams(),
      { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 },
      { economy, haGiangPois: { ...route, routeId: route.id, pois: [] } },
      route,
    );
    const save = setup().session.toSave();
    expect(session.resume(save)).toBe('success');
    expect(loadTrips()).toEqual([]);
    const pose = { lateralM: 0, speedMps: 10, leanRad: 0 };
    session.commit({ ...pose, distM: 9990 }, { ...pose, distM: 10_000 }, 1, 0, 0);
    session.saveNow();
    clearSave();
    expect(loadTrips().map((trip) => trip.tripId)).toEqual([save.tripId]);
  });

  it('remembers that the trip ended without a bike', () => {
    const { rideTo, archived, session } = setup();
    rideTo(9900);
    vi.spyOn(session, 'tandemRole', 'get').mockReturnValue('walker');
    rideTo(10_000);
    expect(archived.at(-1)).toMatchObject({ stranded: true, stats: { finished: true } });
  });

  it('works without an archive', () => {
    const session = new SimSession(
      defaultMotorbike,
      difficulties,
      new URLSearchParams(),
      { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 },
      { economy, haGiangPois: { ...route, routeId: route.id, pois: [] } },
      route,
      { write: () => true },
    );
    expect(session.resume({ ...setup().session.toSave() })).toBe('success');
    const pose = { lateralM: 0, speedMps: 10, leanRad: 0 };
    session.commit({ ...pose, distM: 9990 }, { ...pose, distM: 10_000 }, 1, 0, 0);
    expect(session.finished).toBe(true);
  });
});

describe('the real Ha Giang loop', () => {
  function onNetwork(start: Partial<NetRideState>) {
    const archived: FinishedTrip[] = [];
    const ride: NetRideState = {
      segmentId: haGiangTrip.mainSegmentId,
      dir: 1,
      distM: haGiangRoute.lengthM - 10,
      odometerM: 0,
      lateralM: 0,
      speedMps: 10,
      leanRad: 0,
      ...start,
    };
    const make = (query: string) =>
      new SimSession(
        defaultMotorbike,
        difficulties,
        new URLSearchParams(query),
        ride,
        { economy, haGiangPois, network: haGiangNetwork, trip: haGiangTrip },
        haGiangRoute,
        { write: () => true, archive: (trip) => archived.push(structuredClone(trip)) > 0 },
      );
    const save = { ...make('seed=1&weather=clear').toSave(42), tripId: 'loop-trip' };
    return { archived, save, ride, make };
  }

  it('puts a trip ended by bus away once the player chose the bus', () => {
    const { archived, save, ride, make } = onNetwork({});
    const session = make('');
    expect(session.resume(save)).toBe('success');
    session.commit(
      ride,
      { ...ride, speedMps: 10, distM: haGiangRoute.lengthM, odometerM: 1 },
      0.01,
      0,
      0,
    );
    expect(session.busChoice).toBe(true);
    expect(archived).toEqual([]);
    session.chooseBus();
    expect(archived.at(-1)).toMatchObject({ tripId: 'loop-trip', stats: { finishKind: 'bus' } });
  });

  it('puts a full loop away', () => {
    const { archived, save, ride, make } = onNetwork({ dir: -1, distM: 6 });
    const session = make('');
    save.ride.loopVisited = true;
    expect(session.resume(save)).toBe('success');
    session.commit(ride, { ...ride, speedMps: 10, distM: 5, odometerM: 1 }, 0.01, 0, 0);
    expect(archived.at(-1)).toMatchObject({ stats: { finishKind: 'loop' } });
    expect(parseSave(serializeSave(session.toSave())).ok).toBe(true);
  });
});
