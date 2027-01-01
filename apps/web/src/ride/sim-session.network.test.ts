import { afterEach, expect, it, vi } from 'vitest';
import { defaultMotorbike, difficulties, economy, eventRatePerKm } from '@phuot/content';
import { parseRoadNetwork } from '@phuot/shared';
import type { NetRideState, RoadNetwork, Route, RouteStop, SaveGame } from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

function stop(id: string, distM: number): RouteStop {
  return { id, name: id, kind: 'rest', distM, lat: 0, lon: 0, offsetM: 0 };
}

const route: Route = {
  schemaVersion: 1,
  id: 'ha-giang',
  name: 'Synthetic main road',
  attribution: ['Synthetic test data'],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  lengthM: 20_000,
  points: [0, 20_000].map((distM) => ({ distM, x: distM, y: 0, elevM: 0, lat: 0, lon: 0 })),
  stops: [stop('ha-giang-start', 0), stop('ma-pi-leng', 12_000), stop('meo-vac', 20_000)],
};
const branchStop = stop('cot-co-lung-cu', 19_950);
// Equal local distances deliberately alias unrelated locations on the two roads.
const network: RoadNetwork = parseRoadNetwork({
  schemaVersion: 1,
  id: 'synthetic-ha-giang',
  name: 'Synthetic fork and dead end',
  attribution: route.attribution,
  generatedAt: route.generatedAt,
  origin: route.origin,
  segments: [
    {
      id: route.id,
      name: route.name,
      lengthM: route.lengthM,
      points: route.points,
      stops: route.stops,
    },
    {
      id: 'lung-cu-cot-co',
      name: 'Synthetic Lung Cu branch',
      lengthM: 20_000,
      points: [0, 20_000].map((distM) => ({
        distM,
        x: 1000,
        y: distM,
        elevM: 0,
        lat: 0,
        lon: 0,
      })),
      stops: [stop('lung-cu-start', 0), branchStop],
    },
  ],
  junctions: [
    {
      id: 'lung-cu-fork',
      attachments: [
        { segmentId: route.id, distM: 1000 },
        { segmentId: 'lung-cu-cot-co', distM: 0 },
      ],
    },
  ],
});
const branch = network.segments.find((segment) => segment.id === 'lung-cu-cot-co')!;
const originalRate = eventRatePerKm.phuot;

function position(overrides: Partial<NetRideState> = {}): NetRideState {
  return {
    segmentId: route.id,
    dir: 1,
    distM: 0,
    odometerM: 0,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
    ...overrides,
  };
}

function setup(ride = position(), query = 'seed=1&weather=clear') {
  const write = vi.fn<(save: SaveGame) => boolean>(() => true);
  const session = new SimSession(
    defaultMotorbike,
    { ...difficulties, phuot: { ...difficulties.phuot, failuresEnabled: false } },
    new URLSearchParams(query),
    ride,
    {
      economy,
      network,
      haGiangPois: {
        schemaVersion: 1,
        routeId: route.id,
        generatedAt: route.generatedAt,
        attribution: route.attribution,
        pois: [19_950, 19_980].map((distM) => ({
          id: `main-poi-${distM}`,
          osmId: `node/${distM}`,
          kind: 'fuel' as const,
          name: 'Main road fuel',
          distM,
          lat: 0,
          lon: 0,
          offsetM: 0,
        })),
      },
    },
    route,
    { write },
  );
  return { session, ride, write };
}

function saveAt(ride: SaveGame['ride']): SaveGame {
  const save = setup().session.toSave(42);
  return { ...save, tripId: 'network-trip', ride, realWeather: false };
}

afterEach(() => {
  useGameStore.setState(null, true);
  eventRatePerKm.phuot = originalRate;
  vi.restoreAllMocks();
});

it('1. consumes the same positive fuel for 200 odometer metres forwards and backwards', () => {
  function fuelUsed(dir: 1 | -1) {
    const prev = position({ dir, distM: 1000, odometerM: 7000, speedMps: 10 });
    const { session } = setup(prev);
    const before = session.state.fuelL;
    session.commit(prev, { ...prev, distM: prev.distM + dir * 200, odometerM: 7200 }, 20, 0, 0);
    return before - session.state.fuelL;
  }
  const forwards = fuelUsed(1);
  const backwards = fuelUsed(-1);
  expect(forwards).toBeGreaterThan(0);
  expect(backwards).toBeGreaterThan(0);
  expect(backwards).toBeCloseTo(forwards, 10);
});

it('2. saves the last committed branch position, direction and odometer', () => {
  const prev = position({
    segmentId: branch.id,
    dir: -1,
    distM: 1500,
    odometerM: 9000,
    speedMps: 10,
  });
  const { session } = setup(prev);
  const next = { ...prev, distM: 1300, odometerM: 9200, lateralM: -1.25 };
  session.commit(prev, next, 20, 0, 0);
  expect(session.toSave(42).ride).toEqual({
    segmentId: branch.id,
    dir: -1,
    distM: 1300,
    lateralM: -1.25,
    odometerM: 9200,
  });
});

it('3. resumes a legacy ride and immediately saves normalized main-road coordinates', () => {
  const save = saveAt({ distM: 1234, lateralM: 1.5 });
  const { session } = setup(position(), '');
  expect(session.resume(save)).toBe('success');
  expect(session.toSave(42).ride).toEqual({
    segmentId: 'ha-giang',
    dir: 1,
    odometerM: 1234,
    distM: 1234,
    lateralM: 1.5,
  });
});

it('4. resumes near the branch end with its stop and no main-road POIs', () => {
  // Positive control: the same local distM really does expose POIs on the main road.
  setup(position({ distM: branchStop.distM }));
  expect(useGameStore.getState()?.nearbyPoi?.id).toBe('main-poi-19950');
  expect(useGameStore.getState()?.upcomingPoi?.id).toBe('main-poi-19980');
  const save = saveAt({
    segmentId: branch.id,
    dir: -1,
    distM: branchStop.distM,
    lateralM: 0,
    odometerM: 40_000,
  });
  const { session } = setup(position(), '');
  expect(session.resume(save)).toBe('success');
  expect(useGameStore.getState()?.nearbyStop?.id).toBe('cot-co-lung-cu');
  expect(useGameStore.getState()?.nearbyPoi ?? null).toBeNull();
  expect(useGameStore.getState()?.upcomingPoi ?? null).toBeNull();
});

it.each([
  { segmentId: 'missing-segment', distM: 100 },
  { segmentId: branch.id, distM: branch.lengthM + 1 },
])('5. rejects $segmentId at $distM without changing the current session', (invalid) => {
  const save = saveAt({ ...invalid, dir: 1, odometerM: 50_000, lateralM: 0 });
  const { session, ride, write } = setup(position({ distM: 100 }), '');
  const beforeSave = session.toSave(42);
  const beforeRide = structuredClone(ride);
  const beforeStore = useGameStore.getState();
  expect(session.resume(save)).toBe('unavailable');
  expect(session.toSave(42)).toEqual(beforeSave);
  expect(ride).toEqual(beforeRide);
  expect(useGameStore.getState()).toBe(beforeStore);
  expect(session.preparing).toBe(true);
  expect(write).not.toHaveBeenCalled();
});

it.each([
  { segmentId: route.id, dir: 1, finished: true },
  { segmentId: branch.id, dir: 1, finished: false },
  { segmentId: route.id, dir: -1, finished: false },
] satisfies { segmentId: string; dir: 1 | -1; finished: boolean }[])(
  '6. at the end of $segmentId with dir $dir sets finished to $finished',
  ({ segmentId, dir, finished }) => {
    const lengthM = network.segments.find((segment) => segment.id === segmentId)!.lengthM;
    const prev = position({
      segmentId,
      dir,
      distM: dir === 1 ? lengthM - 1 : lengthM,
      odometerM: 50_000,
      speedMps: dir === 1 ? 10 : 0,
    });
    const { session } = setup(prev);
    // dir -1 stays at the endpoint: merely occupying it must not finish a trip.
    const next: NetRideState = {
      ...prev,
      distM: lengthM,
      odometerM: prev.odometerM + (dir === 1 ? 1 : 0),
      speedMps: 0,
    };
    session.commit(prev, next, 1, 0, 0);
    expect(session.finished).toBe(finished);
    expect(session.stats.finished).toBe(finished);
    expect(useGameStore.getState()?.session.finished).toBe(finished);
  },
);

it.each([
  { segmentId: branch.id, dir: 1 },
  { segmentId: route.id, dir: -1 },
] satisfies { segmentId: string; dir: 1 | -1 }[])(
  '7. fastTravel on $segmentId with dir $dir preserves position, money and time',
  ({ segmentId, dir }) => {
    const { session } = setup(position({ segmentId, dir }));
    // Set an already open stop menu, as save tests do, to isolate fastTravel's own guard.
    session.menu = network.segments.find((segment) => segment.id === segmentId)!.stops[0]!;
    const before = session.toSave(42);
    session.fastTravel();
    const after = session.toSave(42);
    expect(after.ride).toEqual(before.ride);
    expect(after.sim.moneyVnd).toBe(before.sim.moneyVnd);
    expect(after.sim.clockMin).toBe(before.sim.clockMin);
    expect(after.sim).toEqual(before.sim);
    expect(after.stats).toEqual(before.stats);
  },
);

it('8. does not apply Ma Pi Leng fog to a branch with the same local distM', () => {
  // No forced weather and realWeather remains off; seed 1 at 05:00 gives zone fog.
  const main = setup(position({ distM: 12_000 }), 'seed=1&hour=5');
  expect(main.session.toSave().realWeather).toBe(false);
  expect(main.session.weatherStatus).toBe('off');
  expect(main.session.weather.fog).toBe(true);
  const prev = position({
    segmentId: branch.id,
    distM: 12_000,
    odometerM: 40_000,
    speedMps: 10,
  });
  const { session } = setup(prev, 'seed=1&hour=5');
  session.commit(prev, { ...prev, distM: 12_001, odometerM: 40_001 }, 1, 0, 0);
  expect(session.weatherStatus).toBe('off');
  expect(useGameStore.getState()?.weather.fog).toBe(false);
  expect(session.eventState.fogSeen).toBe(false);
  expect(session.event?.trigger.kind ?? null).not.toBe('fogZone');
});

it('9. schedules a random event by odometer while local distance decreases', () => {
  eventRatePerKm.phuot = 1;
  const prev = position({ dir: -1, distM: 1000, odometerM: 6000, speedMps: 10 });
  // Without a season the calendar decides which events can be drawn.
  const { session } = setup(prev, 'seed=1&weather=clear&season=hoa-cai');
  session.eventState.lastEventM = 1000;
  session.commit(prev, { ...prev, distM: 800, odometerM: 6200 }, 20, 0, 0);
  expect(session.event?.trigger.kind).toBe('random');
  expect(session.eventState.lastEventM).toBe(6200);
  expect(useGameStore.getState()?.event).toBe(session.event);
});

it('10. keeps nearby main-road POIs but hides upcoming POIs when travelling backwards', () => {
  setup(position({ dir: -1, distM: 19_950 }));
  expect(useGameStore.getState()?.nearbyPoi?.id).toBe('main-poi-19950');
  expect(useGameStore.getState()?.upcomingPoi ?? null).toBeNull();
});
