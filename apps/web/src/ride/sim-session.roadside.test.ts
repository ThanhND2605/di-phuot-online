import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bikes,
  cutscenes,
  defaultMotorbike,
  difficulties,
  economy,
  eventRatePerKm,
  haGiangPois,
  items,
  laneAssist,
  maintenanceVnd,
  packLimits,
} from '@phuot/content';
import {
  AUTOPILOT_STOP_WINDOW_M,
  finalizePrep,
  initSteerRide,
  parseSave,
  RIDE_ROAD_HALF_WIDTH_M,
  serializeSave,
  stepSteerRide,
  type DifficultyId,
  type MotorbikeParams,
  type RideInput,
  type RoadNetwork,
  type RoadsideEventSpot,
  type Room,
  type Route,
  type SaveGame,
  type SteerRideContext,
} from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

const route: Route = {
  schemaVersion: 1,
  id: 'flat',
  name: 'Flat road',
  generatedAt: '2026-01-01T00:00:00Z',
  attribution: ['fixture'],
  origin: { lat: 0, lon: 0 },
  lengthM: 10_000,
  points: [0, 10_000].map((distM) => ({ distM, x: distM, y: 0, elevM: 100, lat: 0, lon: 0 })),
  stops: [{ id: 'rest', name: 'Rest', kind: 'rest', distM: 9000, lat: 0, lon: 0, offsetM: 0 }],
};
const network: RoadNetwork = { ...route, segments: [route], junctions: [] };
// Just before the end of a 500 m cell, so the bike may stand in the next one.
const corn: RoadsideEventSpot = {
  id: 'flat-2995',
  eventId: 'corn-seller',
  segmentId: 'flat',
  distM: 2995,
  side: 1,
};
const tea: RoadsideEventSpot = { ...corn, id: 'flat-6000', eventId: 'tea-invite', distM: 6000 };
const fastest = bikes.reduce((a, b) => (b.params.maxSpeedMps > a.params.maxSpeedMps ? b : a));

const GAS: RideInput = { throttle: 1, brake: 0, steer: 0 };
const BRAKE: RideInput = { throttle: 0, brake: 1, steer: 0 };
const IDLE: RideInput = { throttle: 0, brake: 0, steer: 0 };
const DT_S = 0.05;

type Trip = Parameters<NonNullable<SimSession['content']['roadsideEvents']>>[0];
function setup({
  query = 'weather=clear&seed=1',
  difficulty = 'phuot' as DifficultyId,
  distM = 2300,
  dir = 1 as 1 | -1,
  speedMps = 0,
  params = defaultMotorbike as MotorbikeParams,
  spots = [corn, tea] as readonly RoadsideEventSpot[],
  roadsideEvents = ((): readonly RoadsideEventSpot[] => spots) as (
    trip: Trip,
  ) => readonly RoadsideEventSpot[],
} = {}) {
  let ride = initSteerRide(network, {
    segmentId: route.id,
    distM,
    dir,
    lateralM: 0,
    speedMps,
    leanRad: 0,
    odometerM: 0,
  });
  const write = vi.fn<(save: SaveGame) => boolean>(() => true);
  const session = new SimSession(
    params,
    { ...difficulties, phuot: { ...difficulties.phuot, failuresEnabled: false } },
    new URLSearchParams(query && `${query}&difficulty=${difficulty}`),
    ride,
    { economy, haGiangPois: { ...haGiangPois, pois: [] }, network, cutscenes, roadsideEvents },
    route,
    { write, writeGroup: () => true },
  );
  session.state.moneyVnd = 500_000;
  const ctx: SteerRideContext = {
    network,
    params: session.params,
    roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
    dtS: DT_S,
    assist: laneAssist[difficulty],
    gradeAt: () => 0,
    curvatureAt: () => 0,
    offRoad: { groundElevM: () => 100 },
  };
  /** One frame as the world plays it: nothing moves while a card or a menu is open. */
  function tick(input: RideInput = IDLE) {
    session.setAutopilotKeys(input.steer, input.throttle > 0 || input.brake > 0);
    if (session.paused) return;
    ctx.params = session.params;
    const command = session.steering(input);
    const result = stepSteerRide(ride, command, ctx);
    session.commit(ride, result.state, DT_S, 0, input.brake);
    ride = result.state;
  }
  /** Rides on until something happens; fails when it does not within the time. */
  function until(happened: () => boolean, input: RideInput = IDLE, maxS = 60) {
    for (let i = 0; i < maxS / DT_S; i++) {
      if (happened()) return;
      tick(input);
    }
    expect(happened(), `not within ${maxS} s, at ${ride.distM} m`).toBe(true);
  }
  function run(seconds: number, input: RideInput = IDLE) {
    for (let i = 0; i < seconds / DT_S; i++) tick(input);
  }
  return {
    session,
    write,
    tick,
    until,
    run,
    get ride() {
      return ride;
    },
  };
}
function snapshot() {
  const state = useGameStore.getState();
  if (state === null) throw new Error('Missing game snapshot');
  return state;
}
const offered = () => snapshot().nearbyEvent;

function depart(session: SimSession) {
  const prep = finalizePrep({
    difficulty: session.difficulty,
    seed: session.seed,
    startWeekday: 6,
    bike: bikes.find(({ id }) => id === 'wave')!,
    maintain: [],
    inventory: { water: 2, camera: 1 },
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!prep.ok) throw new Error(prep.reason);
  session.startPrepared(prep, { bikeId: 'wave' });
}
/** A trip that is really saved, with the bike standing at a stall. */
function saved(distM = corn.distM) {
  const game = setup({ query: '', distM });
  depart(game.session);
  return game;
}
function resumed(save: SaveGame) {
  // As it comes back from the browser's storage, not as an object that was never written.
  const parsed = parseSave(serializeSave(save));
  if (!parsed.ok) throw new Error('The save is not valid');
  const game = setup({ query: '', distM: 0 });
  expect(game.session.resume(parsed.save)).toBe('success');
  return game;
}

const rates = { ...eventRatePerKm };
beforeEach(() => {
  // Only what waits beside the road; nothing may pop up on the way.
  for (const id of Object.keys(eventRatePerKm) as DifficultyId[]) eventRatePerKm[id] = 0;
});
afterEach(() => {
  Object.assign(eventRatePerKm, rates);
  useGameStore.setState(null, true);
  vi.unstubAllGlobals();
});

describe('riding past a place', () => {
  it.each([1, -1] as const)('changes nothing about the ride, in direction %s', (dir) => {
    const start = { dir, distM: 2995 - 700 * dir };
    const plain = setup({ ...start, spots: [] });
    const alone = Array.from({ length: 700 }, () => {
      plain.tick(GAS);
      return [plain.ride.speedMps, plain.ride.distM];
    });
    const game = setup(start);
    const seen = new Set<string | undefined>();
    for (const expected of alone) {
      game.tick(GAS);
      expect([game.ride.speedMps, game.ride.distM]).toEqual(expected);
      expect(game.session.event).toBeUndefined();
      seen.add(offered()?.spot.id);
    }
    expect((game.ride.distM - corn.distM) * dir).toBeGreaterThan(100);
    // The button came and went.
    expect([...seen]).toEqual([undefined, corn.id]);
    expect(offered()).toBeUndefined();
    expect(game.session.toSave().usedEventSpotIds).toBeUndefined();
  });

  it('on autopilot does not stop there either', () => {
    const game = setup({ difficulty: 'relaxed' });
    game.session.toggleAutopilot();
    game.until(() => game.ride.distM > corn.distM + 100);
    expect(game.session.autopilotOn).toBe(true);
    expect(game.ride.speedMps).toBeGreaterThan(10);
  });
});

describe('pressing the button', () => {
  it.each(
    (['relaxed', 'phuot', 'real'] as const).flatMap((difficulty) =>
      ([1, -1] as const).map((dir) => [difficulty, dir] as const),
    ),
  )('stops the bike gently at the place with the gas still held (%s, %s)', (difficulty, dir) => {
    const game = setup({ difficulty, dir, distM: 2995 - 900 * dir });
    game.until(() => offered() !== undefined, GAS);
    expect(offered()).toEqual({ spot: corn, here: false });
    expect(snapshot().visitingEvent).toBe(false);
    expect(game.ride.speedMps).toBeGreaterThan(11);
    game.session.visitEvent();
    expect(snapshot().visitingEvent).toBe(true);
    expect(game.session.event).toBeUndefined();
    let hardest = 0;
    let before = game.ride.speedMps;
    for (let i = 0; i < 60 / DT_S && !game.session.event; i++) {
      game.tick(GAS);
      // The last bit below walking pace may go at once.
      if (!game.session.event) hardest = Math.max(hardest, before - game.ride.speedMps);
      before = game.ride.speedMps;
    }
    expect(game.session.event?.id).toBe('corn-seller');
    expect(snapshot().event).toBe(game.session.event);
    expect(Math.abs(game.ride.distM - corn.distM)).toBeLessThanOrEqual(15);
    expect(game.ride.speedMps).toBe(0);
    expect(hardest / DT_S).toBeLessThanOrEqual(defaultMotorbike.brakeDecelMps2 + 0.5);
    expect(snapshot().visitingEvent).toBe(false);
    expect(offered()).toBeUndefined();
  });

  it('works up to the last moment the button is there, also on the fastest bike', () => {
    const start = { distM: 1500, params: fastest.params };
    const first = setup(start);
    let last = 0;
    for (let i = 0; first.ride.distM < corn.distM; i++) {
      first.tick(GAS);
      if (offered()) last = i;
    }
    expect(last).toBeGreaterThan(0);
    const game = setup(start);
    for (let i = 0; i <= last; i++) game.tick(GAS);
    expect(offered()?.spot).toBe(corn);
    expect(game.ride.speedMps).toBeGreaterThan(20);
    game.session.visitEvent();
    game.until(() => game.session.event !== undefined, GAS);
    expect(Math.abs(game.ride.distM - corn.distM)).toBeLessThanOrEqual(AUTOPILOT_STOP_WINDOW_M);
  });

  it('opens the card once and leaves the rider alone afterwards', () => {
    const game = setup({ distM: 2600 });
    game.until(() => offered() !== undefined, GAS);
    game.session.visitEvent();
    game.until(() => game.session.event !== undefined, GAS);
    expect(game.session.choose('pass')).toBe('success');
    game.run(20, GAS);
    expect(game.session.event).toBeUndefined();
    expect(game.ride.speedMps).toBeGreaterThan(10);
    expect(game.ride.distM).toBeGreaterThan(corn.distM + 200);
  });

  it('at a standstill a little way off rides there by itself', () => {
    const game = setup({ distM: 2995 - 120 });
    game.tick();
    game.run(0.2);
    expect(offered()).toEqual({ spot: corn, here: false });
    game.session.visitEvent();
    game.until(() => game.session.event !== undefined);
    expect(Math.abs(game.ride.distM - corn.distM)).toBeLessThanOrEqual(15);
  });

  it('right beside the place opens the card at once, also a little past it', () => {
    for (const distM of [2985, 2995, 3008]) {
      const game = setup({ distM });
      game.run(0.2);
      expect(offered()).toEqual({ spot: corn, here: true });
      game.session.visitEvent();
      expect(game.session.event?.id).toBe('corn-seller');
      expect(game.session.paused).toBe(true);
      expect(game.ride.distM).toBeCloseTo(distM, 0);
    }
  });

  it('does nothing without a place to visit', () => {
    const game = setup({ distM: 1000 });
    game.run(0.2);
    expect(offered()).toBeUndefined();
    game.session.visitEvent();
    game.run(1, GAS);
    expect(snapshot().visitingEvent).toBe(false);
    expect(game.ride.speedMps).toBeGreaterThan(1);
  });

  it('with the autopilot on is steered there, and the card ends the autopilot as ever', () => {
    const game = setup({ difficulty: 'relaxed', distM: 2400 });
    game.session.toggleAutopilot();
    game.until(() => offered() !== undefined);
    game.session.visitEvent();
    game.until(() => game.session.event !== undefined);
    expect(Math.abs(game.ride.distM - corn.distM)).toBeLessThanOrEqual(15);
    expect(game.session.autopilotOn).toBe(false);
    game.session.choose('pass');
    game.session.toggleAutopilot();
    game.until(() => game.ride.distM > corn.distM + 150);
  });
});

describe("changing one's mind", () => {
  function approaching(input: RideInput) {
    const game = setup({ distM: 2300 });
    game.until(() => offered() !== undefined, GAS);
    game.session.visitEvent();
    game.run(0.5, input);
    expect(snapshot().visitingEvent).toBe(true);
    return game;
  }
  function ridesOn(game: ReturnType<typeof setup>) {
    game.run(0.1, GAS);
    expect(snapshot().visitingEvent).toBe(false);
    game.until(() => game.ride.distM > corn.distM + 100, GAS);
    expect(game.session.event).toBeUndefined();
  }

  it('gas that was held already is no new wish, but pressing it again is', () => {
    const game = approaching(GAS);
    game.run(0.1);
    expect(snapshot().visitingEvent).toBe(true);
    ridesOn(game);
  });

  it('the gas fades out over some frames after the key is up', () => {
    const game = approaching(GAS);
    for (const throttle of [0.8, 0.5, 0.2]) {
      // The finger is up already; only the smoothed value is still there.
      game.session.setAutopilotKeys(0, false);
      const command = game.session.steering({ ...IDLE, throttle });
      expect(command.throttle).toBeLessThan(0.99);
    }
    expect(game.session.toSave().pendingEventIds).toEqual([]);
    game.run(0.1);
    expect(snapshot().visitingEvent).toBe(true);
    ridesOn(game);
  });

  it('a second press of the button', () => {
    const game = approaching(IDLE);
    game.session.visitEvent();
    expect(snapshot().visitingEvent).toBe(false);
    ridesOn(game);
  });

  it('braking only makes it slower: afterwards the bike still goes to the place', () => {
    const game = approaching(IDLE);
    game.until(() => game.ride.speedMps === 0, BRAKE);
    expect(corn.distM - game.ride.distM).toBeGreaterThan(AUTOPILOT_STOP_WINDOW_M);
    expect(snapshot().visitingEvent).toBe(true);
    game.until(() => game.session.event !== undefined);
    expect(Math.abs(game.ride.distM - corn.distM)).toBeLessThanOrEqual(15);
  });

  it('the rider keeps the steering', () => {
    const game = approaching(IDLE);
    expect(game.session.steering({ ...IDLE, steer: 0.4 }).steer).toBeCloseTo(0.4, 5);
  });

  it.each([
    ['a crash', (session: SimSession) => (session.crash(20), session.endCrash())],
    ['the backpack', (session: SimSession) => (session.toggleBackpack(), session.toggleBackpack())],
    [
      'the map',
      (session: SimSession) => (
        session.setHudOverlay('map', true),
        session.setHudOverlay('map', false)
      ),
    ],
  ])('%s in between ends it', (_, interrupt) => {
    const game = approaching(IDLE);
    interrupt(game.session);
    game.run(0.2);
    expect(snapshot().visitingEvent).toBe(false);
    game.run(3);
    expect(game.session.event).toBeUndefined();
  });
});

describe('who may stop the bike', () => {
  it('a passenger gets the button only when the bike stands there', () => {
    const game = setup({ distM: 2895 });
    game.session.setTandem({
      state: () => ({
        kind: 'paired',
        role: 'passenger',
        partnerId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
        epoch: 1,
        partnerConnected: true,
        partnerLastSeenMs: 0,
      }),
      publishBikeState: () => undefined,
    });
    const moveTo = (distM: number, speedMps: number) => {
      const from = { ...game.ride };
      game.session.commit(from, { ...from, distM, speedMps, odometerM: distM }, 0.2, 0, 0);
    };
    moveTo(2905, 10);
    expect(offered()).toBeUndefined();
    moveTo(2990, 3);
    expect(offered()).toEqual({ spot: corn, here: true });
    game.session.visitEvent();
    expect(game.session.event?.id).toBe('corn-seller');
  });

  it('nobody without fuel is sent on a way the bike cannot go', () => {
    const game = setup({ distM: 2895 });
    game.session.state.fuelL = 0;
    game.run(0.2);
    expect(offered()).toBeUndefined();
    const beside = setup({ distM: 2990 });
    beside.session.state.fuelL = 0;
    beside.run(0.2);
    expect(offered()).toEqual({ spot: corn, here: true });
  });
});

describe('a place is used up by what it gave', () => {
  it('buying ends it for this trip, also after loading the trip again', () => {
    const { session } = saved();
    session.visitEvent();
    expect(session.choose('buy')).toBe('success');
    expect(offered()).toBeUndefined();
    session.visitEvent();
    expect(session.event).toBeUndefined();
    const save = session.toSave();
    expect(save.usedEventSpotIds).toEqual([corn.id]);
    const later = resumed(save);
    expect(offered()).toBeUndefined();
    expect(later.session.toSave().usedEventSpotIds).toEqual([corn.id]);
    // The other place is still there.
    const elsewhere = resumed({ ...save, ride: { ...save.ride, distM: tea.distM } });
    expect(offered()?.spot).toEqual(tea);
    elsewhere.session.visitEvent();
    expect(elsewhere.session.choose('join')).toBe('success');
    expect(elsewhere.session.toSave().usedEventSpotIds).toEqual([corn.id, tea.id]);
  });

  it('saying no costs nothing and leaves it there', () => {
    const { session } = saved();
    session.visitEvent();
    expect(session.choose('pass')).toBe('success');
    expect(offered()).toEqual({ spot: corn, here: true });
    expect('usedEventSpotIds' in session.toSave()).toBe(false);
    session.visitEvent();
    expect(session.event?.id).toBe('corn-seller');
  });

  it('a purchase that fails leaves it there', () => {
    const { session } = saved();
    session.state.moneyVnd = 5000;
    session.visitEvent();
    expect(session.choose('buy')).toBe('insufficientFunds');
    expect(session.event?.id).toBe('corn-seller');
    expect('usedEventSpotIds' in session.toSave()).toBe(false);
  });

  it('cannot be bought twice by loading a trip that was saved with the card open', () => {
    const { session } = saved();
    session.visitEvent();
    const save = session.toSave();
    expect(save.pendingEventIds).toEqual([]);
    const { session: later } = resumed(save);
    expect(later.event).toBeUndefined();
    expect(offered()).toEqual({ spot: corn, here: true });
    later.visitEvent();
    const before = later.state.moneyVnd;
    expect(later.choose('buy')).toBe('success');
    expect(before - later.state.moneyVnd).toBe(20_000);
    expect(later.toSave().usedEventSpotIds).toEqual([corn.id]);
    expect(offered()).toBeUndefined();
  });

  it('a new trip starts with every place', () => {
    const { session } = saved();
    session.visitEvent();
    session.choose('buy');
    expect(saved().session.toSave().usedEventSpotIds).toBeUndefined();
    expect(offered()?.spot).toEqual(corn);
  });

  it('never writes a save that is too long to be read again', () => {
    const { session } = saved();
    const ids = Array.from({ length: 64 }, (_, i) => `old-${i}`);
    const { session: later } = resumed({ ...session.toSave(), usedEventSpotIds: ids });
    later.visitEvent();
    expect(later.choose('buy')).toBe('success');
    const parsed = parseSave(serializeSave(later.toSave()));
    expect(parsed.ok && parsed.save.usedEventSpotIds).toEqual([...ids.slice(1), corn.id]);
  });
});

describe('cards from older saves and from the address bar', () => {
  it('a card that was waiting in the save opens at once and uses up no place', () => {
    const { session } = saved();
    const { session: later } = resumed({ ...session.toSave(), pendingEventIds: ['corn-seller'] });
    expect(later.event?.id).toBe('corn-seller');
    expect(later.toSave().pendingEventIds).toEqual(['corn-seller']);
    expect(later.choose('buy')).toBe('success');
    expect('usedEventSpotIds' in later.toSave()).toBe(false);
    expect(offered()?.spot).toEqual(corn);
  });

  it('?event= opens its card at once', () => {
    const game = setup({ query: 'weather=clear&seed=1&event=corn-seller', distM: 500 });
    game.tick();
    expect(game.session.event?.id).toBe('corn-seller');
  });
});

describe('the mini game of a stall', () => {
  it('belongs to the stall, not to where the bike came to a stop', () => {
    const game = setup({ distM: 3006 });
    game.run(0.2);
    game.session.visitEvent();
    // 2,995 m is in the sixth stretch of 500 m; the bike stands in the seventh.
    expect(game.session.cornMiniGamePlaceId).toBe('flat:5');
    game.session.choose('pass');
    expect(game.session.cornMiniGamePlaceId).toBeUndefined();
  });
});

describe('the places of a trip', () => {
  /** One place per trip, named after everything that decides it. */
  const byTrip = ({ seed, seasonId, difficultyId }: Trip): readonly RoadsideEventSpot[] => [
    { ...corn, id: `${seed}-${seasonId}-${difficultyId}`, distM: 100 },
  ];

  it('follow the room that is joined', () => {
    const room: Room = {
      code: 'ABC234',
      hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
      difficultyId: 'real',
      seed: 777,
      status: 'riding',
      seasonId: 'lua-chin',
    };
    const { session } = setup({ query: '', distM: 0, roadsideEvents: byTrip });
    expect(session.enterGroup(room)).toBe(true);
    depart(session);
    expect(offered()?.spot.id).toBe('777-lua-chin-real');
  });

  it('follow the trip that is loaded', () => {
    const { session } = saved(0);
    const save: SaveGame = { ...session.toSave(), seed: 4321, seasonId: 'hoa-cai' };
    const game = setup({ query: '', distM: 0, roadsideEvents: byTrip });
    expect(game.session.resume(save)).toBe('success');
    expect(offered()?.spot.id).toBe('4321-hoa-cai-phuot');
  });

  it('do not show before the trip has begun, and a road without any has no button', () => {
    setup({ query: '', distM: corn.distM });
    expect(useGameStore.getState()?.nearbyEvent).toBeUndefined();
    const game = setup({ distM: corn.distM, spots: [] });
    game.run(0.2);
    expect(offered()).toBeUndefined();
  });
});
