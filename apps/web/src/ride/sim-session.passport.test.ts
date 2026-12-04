import { afterEach, expect, it, vi } from 'vitest';
import {
  bikes,
  defaultMotorbike,
  difficulties,
  economy,
  eventRatePerKm,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
  haGiangTrip,
  items,
  maintenanceVnd,
  packLimits,
} from '@phuot/content';
import {
  buildPassportCatalog,
  finalizePrep,
  PASSPORT_STOP_RADIUS_M,
  stampKeyId,
  type NetRideState,
  type Room,
  type SaveGame,
  type StampKey,
} from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

function required<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new Error(`Missing real fixture: ${name}`);
  return value;
}
function stop(id: string) {
  for (const segment of haGiangNetwork.segments) {
    const found = segment.stops.find((entry) => entry.id === id);
    if (found !== undefined) return { stop: found, segment };
  }
  throw new Error(`Missing real stop: ${id}`);
}
function key(id: string): StampKey {
  return { networkId: haGiangNetwork.id, segmentId: stop(id).segment.id, stopId: id };
}
function position(id = 'tp-ha-giang', offsetM = 0): NetRideState {
  const fixture = stop(id);
  return {
    segmentId: fixture.segment.id,
    distM: fixture.stop.distM + offsetM,
    dir: 1,
    odometerM: 0,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
  };
}
const catalogIds = new Set(buildPassportCatalog(haGiangNetwork).map(stampKeyId));
const originalRate = eventRatePerKm.phuot;
function setup(ride = position(), query = '', withTrip = true) {
  // Isolate arrival from random event menus without introducing a dev URL.
  eventRatePerKm.phuot = 0;
  const recordArrival = vi.fn<(key: StampKey) => void>();
  const session = new SimSession(
    defaultMotorbike,
    { ...difficulties, phuot: { ...difficulties.phuot, failuresEnabled: false } },
    new URLSearchParams(query),
    ride,
    { economy, haGiangPois, network: haGiangNetwork, ...(withTrip ? { trip: haGiangTrip } : {}) },
    haGiangRoute,
    { write: () => true, writeGroup: () => true },
  );
  session.setPassport({ recordArrival });
  return { session, ride, recordArrival };
}
function start(session: SimSession) {
  const result = finalizePrep({
    difficulty: session.difficulty,
    seed: session.seed,
    startWeekday: 6,
    bike: required(
      bikes.find((entry) => entry.id === 'wave'),
      'wave',
    ),
    maintain: [],
    inventory: { water: 2, camera: 1 },
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!result.ok) throw new Error(`Preparation failed: ${result.reason}`);
  session.startPrepared(result);
}
function move(session: SimSession, prev: NetRideState, overrides: Partial<NetRideState>) {
  const next = {
    ...prev,
    ...overrides,
    speedMps: Math.max(10, overrides.speedMps ?? 10),
    odometerM: prev.odometerM + 1,
  };
  expect(session.paused).toBe(false);
  session.commit(prev, next, 0.1, 0, 0);
  return next;
}
function snapshot(at: NetRideState): SaveGame {
  const { session } = setup(at);
  start(session);
  return session.toSave(42);
}
afterEach(() => {
  useGameStore.setState(null, true);
  eventRatePerKm.phuot = originalRate;
  vi.restoreAllMocks();
});

it('waits through preparation, then stamps the origin exactly once on startPrepared', () => {
  const { session, recordArrival } = setup();
  session.setForecast(null, 'fallback'); // public path that calls publish
  session.saveNow();
  expect(recordArrival).not.toHaveBeenCalled();
  start(session);
  start(session);
  expect(recordArrival.mock.calls).toEqual([
    [
      {
        networkId: 'ha-giang',
        segmentId: 'ha-giang',
        stopId: 'tp-ha-giang',
      },
    ],
  ]);
});

it('stamps Bac Sum on commit once, including repeated frames and a return in reverse', () => {
  const { session, ride, recordArrival } = setup(position('doc-bac-sum', -500));
  start(session);
  let next = move(session, ride, { distM: stop('doc-bac-sum').stop.distM });
  next = move(session, next, { distM: next.distM + 1 });
  next = move(session, next, { distM: next.distM + 500 });
  move(session, next, { ...position('doc-bac-sum'), dir: -1 });
  expect(recordArrival.mock.calls).toEqual([[key('doc-bac-sum')]]);
});

it.each([-201, -200, 200, 201])(
  'arrival at signed distance %s m respects inclusive 200 m at high speed',
  (offsetM) => {
    expect(PASSPORT_STOP_RADIUS_M).toBe(200);
    const { session, ride, recordArrival } = setup(position('doc-bac-sum', -500));
    start(session);
    const next = move(session, ride, { ...position('doc-bac-sum', offsetM), speedMps: 20 });
    expect(next.speedMps * 3.6).toBeGreaterThan(15);
    expect(session.menu).toBeUndefined();
    expect(recordArrival.mock.calls).toEqual(
      Math.abs(offsetM) <= 200 ? [[key('doc-bac-sum')]] : [],
    );
  },
);

it.each(['cot-co-lung-cu', 'du-gia'])('stamps %s only on its own segment', (id) => {
  const fixture = position(id);
  const own = setup({ ...fixture, distM: fixture.distM - 500 });
  start(own.session);
  move(own.session, own.ride, fixture);
  expect(own.recordArrival.mock.calls).toEqual([[key(id)]]);
});

it.each([true, false])('stamps Meo Vac before the early return (trip=%s)', (withTrip) => {
  const { session, ride, recordArrival } = setup(position('meo-vac', -500), '', withTrip);
  start(session);
  // The bus choice/finish is at the main endpoint, 65 m beyond the stop.
  const meoVac = stop('meo-vac');
  expect(meoVac.segment.lengthM - meoVac.stop.distM).toBeLessThanOrEqual(PASSPORT_STOP_RADIUS_M);
  move(session, ride, { ...position('meo-vac'), distM: meoVac.segment.lengthM });
  expect(withTrip ? session.busChoice : session.finished).toBe(true);
  expect(recordArrival.mock.calls).toEqual([[key('meo-vac')]]);
});

it('stamps the origin on a loop finish before the trip pause return', () => {
  const { session, ride, recordArrival } = setup(position('tp-ha-giang', 500));
  start(session);
  session.loopVisited = true;
  move(session, ride, { ...position(), dir: -1 });
  expect(session.finished).toBe(true);
  expect(recordArrival.mock.calls).toEqual([[key('tp-ha-giang')]]);
});

it('nearby service POIs do not mask a RouteStop and never become passport keys', () => {
  const pair = required(
    haGiangPois.pois.flatMap((poi) => {
      const segment = required(
        haGiangNetwork.segments.find((entry) => entry.id === (poi.segmentId ?? haGiangRoute.id)),
        'POI segment',
      );
      return segment.stops
        .filter((entry) => Math.abs(entry.distM - poi.distM) <= 120)
        .map((entry) => ({ poi, entry, segment }));
    })[0],
    'service within 120 m of a stop',
  );
  const at = position(pair.entry.id);
  const { session, ride, recordArrival } = setup({ ...at, distM: at.distM + 500 });
  start(session);
  move(session, ride, at);
  const nearbyPoi = useGameStore.getState()?.nearbyPoi;
  if (nearbyPoi === undefined) throw new Error('Expected a nearby service POI');
  expect(Math.abs(nearbyPoi.distM - pair.entry.distM)).toBeLessThanOrEqual(120);
  expect(haGiangPois.pois).toContainEqual(nearbyPoi);
  expect(recordArrival.mock.calls).toEqual([[key(pair.entry.id)]]);
  expect(recordArrival.mock.calls.flat().every((entry) => catalogIds.has(stampKeyId(entry)))).toBe(
    true,
  );
  // Also visit a service away from every stop, so a POI-only stamp would be caught.
  const isolated = required(
    haGiangPois.pois.find(
      (poi) =>
        !buildPassportCatalog(haGiangNetwork).some(
          (entry) =>
            entry.segmentId === (poi.segmentId ?? haGiangRoute.id) &&
            Math.abs(entry.distM - poi.distM) <= 200,
        ),
    ),
    'isolated service',
  );
  const away = setup({
    ...position(),
    segmentId: isolated.segmentId ?? haGiangRoute.id,
    distM: isolated.distM,
  });
  start(away.session);
  move(away.session, away.ride, {});
  expect(away.recordArrival).not.toHaveBeenCalled();
});

it.each(['success', 'interrupted-near', 'interrupted-away'] as const)(
  'fastTravel stamps only the actual arrival: %s',
  (mode) => {
    const target = stop('doc-bac-sum').stop;
    const from =
      mode === 'interrupted-away'
        ? position()
        : position('doc-bac-sum', mode === 'success' ? -500 : -300);
    const fromM = from.distM;
    const { session, recordArrival } = setup(from);
    start(session);
    recordArrival.mockClear();
    session.menu = stop('tp-ha-giang').stop;
    if (mode !== 'success') session.state.stamina = 0.000001;
    expect(session.fastTravel()).toBe(mode === 'success' ? 'success' : 'interrupted');
    const arrivedM = session.toSave().ride.distM;
    if (mode === 'interrupted-away') {
      expect(arrivedM).toBeGreaterThan(fromM);
      expect(arrivedM).toBeLessThan(target.distM - PASSPORT_STOP_RADIUS_M);
      expect(recordArrival).not.toHaveBeenCalled();
    } else {
      expect(Math.abs(arrivedM - target.distM)).toBeLessThanOrEqual(PASSPORT_STOP_RADIUS_M);
      expect(recordArrival.mock.calls).toEqual([[key(target.id)]]);
    }
  },
);

it.each(['solo', 'group'] as const)(
  'resume %s stamps only the present stop without backfilling earlier stops',
  (mode) => {
    const save = snapshot(position('doc-tham-ma'));
    const { session, recordArrival } = setup();
    const room: Room = {
      code: 'ABC234',
      hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
      difficultyId: save.difficultyId,
      seed: save.seed,
      status: 'riding',
    };
    expect(mode === 'solo' ? session.resume(save) : session.resumeGroup(room, save)).toBe(
      'success',
    );
    expect(recordArrival.mock.calls).toEqual([[key('doc-tham-ma')]]);
  },
);
it('resume away from stops creates no stamps', () => {
  const save = snapshot(position('doc-bac-sum', -500));
  const { session, recordArrival } = setup();
  expect(session.resume(save)).toBe('success');
  expect(recordArrival).not.toHaveBeenCalled();
});
it('repeated publish and saveNow do not produce arrival callbacks', () => {
  const { session, ride, recordArrival } = setup(position('doc-bac-sum', -500));
  start(session);
  // The World shares this mutable pose; publishing it alone must not count as arrival.
  Object.assign(ride, position('doc-bac-sum'));
  for (let i = 0; i < 3; i++) {
    session.setForecast(null, 'fallback'); // invokes publish at a previously unseen stop
    expect(session.saveNow()).toBe(true);
  }
  expect(recordArrival).not.toHaveBeenCalled();
});

// Audited URL readers: SimSession, World, SkyWeather, FlyCamera and room-client.
const devParams = [
  ['net', 'local'],
  ['km', '0'],
  ['fuel', '3'],
  ['difficulty', 'phuot'],
  ['seed', '1'],
  ['fly', '1'],
  ['event', 'unknown-preview'],
  ['hour', '12'],
  ['weather', 'clear'],
  ['skipPrep', '0'],
  ['skipPrep', '1'],
  ['segment', 'ha-giang'],
  ['dir', '-1'],
  ['cutscene', 'preview'],
  ['cliff', '1'],
  ['wall', '1'],
  ['tree', '1'],
  ['crash', 'light'],
  ['speed', '30'],
];
it.each(devParams)('dev URL %s=%s blocks arrival at start and commit', (name, value) => {
  const { session, ride, recordArrival } = setup(position(), `${name}=${value}`);
  if (session.preparing) start(session);
  expect(session.preparing).toBe(false);
  move(session, ride, position('doc-bac-sum'));
  expect(recordArrival).not.toHaveBeenCalled();
});
it.each(['unset', 'undefined'] as const)(
  'arrival without a sink (%s) keeps the game running',
  (mode) => {
    const { session, ride } = setup(position('doc-bac-sum', -500));
    // Use a fresh instance for the never-installed case.
    const bare =
      mode === 'unset'
        ? new SimSession(
            defaultMotorbike,
            difficulties,
            new URLSearchParams(),
            ride,
            { economy, haGiangPois, network: haGiangNetwork, trip: haGiangTrip },
            haGiangRoute,
            { write: () => true },
          )
        : session;
    if (mode === 'undefined') bare.setPassport(undefined);
    start(bare);
    move(bare, ride, position('doc-bac-sum'));
    expect(bare.toSave().ride.distM).toBe(stop('doc-bac-sum').stop.distM);
    expect(bare.preparing).toBe(false);
  },
);
it('contains a specific sink failure during start and commit and continues simulation', () => {
  const { session, ride } = setup();
  const failure = new Error('passport storage unavailable');
  const recordArrival = vi.fn<(key: StampKey) => void>(() => {
    throw failure;
  });
  session.setPassport({ recordArrival });
  start(session); // unexpected exceptions fail this test, including a not-implemented stub
  expect(session.preparing).toBe(false);
  const before = session.state.clockMin;
  move(session, ride, position('doc-bac-sum'));
  expect(session.state.clockMin).toBeGreaterThan(before);
  expect(session.toSave().ride.distM).toBe(stop('doc-bac-sum').stop.distM);
  expect(recordArrival.mock.calls).toEqual([[key('tp-ha-giang')], [key('doc-bac-sum')]]);
  expect(recordArrival.mock.results).toEqual([
    { type: 'throw', value: failure },
    { type: 'throw', value: failure },
  ]);
});

it.each(['cot-co-lung-cu', 'du-gia'])('main-road distM alias never stamps branch stop %s', (id) => {
  const at = { ...position(id), segmentId: haGiangRoute.id };
  const { session, ride, recordArrival } = setup({ ...at, distM: at.distM - 500 });
  start(session);
  move(session, ride, at);
  expect(recordArrival.mock.calls.flat().filter((entry) => entry.stopId === id)).toEqual([]);
});

it.each(['', 'net=local'])('group start and commit use the passport URL guard (%s)', (query) => {
  const { session, ride, recordArrival } = setup(position(), query);
  const room: Room = {
    code: 'ABC234',
    hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
    difficultyId: 'phuot',
    seed: 1,
    status: 'riding',
  };
  expect(session.enterGroup(room)).toBe(true);
  start(session);
  move(session, ride, position('doc-bac-sum'));
  expect(recordArrival.mock.calls).toEqual(
    query === '' ? [[key('tp-ha-giang')], [key('doc-bac-sum')]] : [],
  );
});

it('fastTravel from the origin records only the destination, without backfilling the departed stop', () => {
  const { session, recordArrival } = setup();
  start(session);
  recordArrival.mockClear();
  session.menu = stop('tp-ha-giang').stop;
  expect(session.fastTravel()).toBe('success');
  expect(session.toSave().ride.distM).toBe(stop('doc-bac-sum').stop.distM);
  expect(recordArrival.mock.calls).toEqual([[key('doc-bac-sum')]]);
});
