import { afterEach, expect, it } from 'vitest';
import {
  bikes,
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangRoute,
  haGiangTrip,
  laneAssist,
} from '@phuot/content';
import {
  FINISH_TOLERANCE_M,
  MAX_STEP_S,
  RIDE_ROAD_HALF_WIDTH_M,
  SPEED_SCALE,
  initSteerRide,
  parseRoadNetwork,
  routeFrameAt,
  stepSteerRide,
  type MotorbikeParams,
  type SteerRideContext,
} from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

function requiredFixture<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new Error(`Missing real fixture: ${name}`);
  return value;
}

const junction = requiredFixture(
  haGiangNetwork.junctions.find((entry) => entry.id === 'nga-ba-meo-vac'),
  'Meo Vac junction',
);
const main = requiredFixture(
  haGiangNetwork.segments.find((entry) => entry.id === haGiangTrip.mainSegmentId),
  'main road',
);
const loop = requiredFixture(
  haGiangNetwork.segments.find((entry) => entry.id === haGiangTrip.loopSegmentId),
  'Du Gia loop',
);

function straightPoints(lengthM: number, startX = 0) {
  return [0, lengthM].map((distM) => ({
    distM,
    x: startX + distM,
    y: 0,
    elevM: 100,
    lat: 0,
    lon: (startX + distM) / 111_320,
  }));
}

// Preserve the real entry attachments, lengths, IDs and bus stop. Straight, flat
// geometry isolates crossing from bends, terrain loading and manual steering.
// Only the entry junction is needed; this fixture does not model the loop exit.
const network = parseRoadNetwork({
  ...haGiangNetwork,
  segments: [
    { ...main, points: straightPoints(main.lengthM) },
    { ...loop, points: straightPoints(loop.lengthM, main.lengthM) },
  ],
  junctions: [junction],
});
const route = { ...haGiangRoute, points: straightPoints(main.lengthM) };
const trip = { ...haGiangTrip, progressExcludedJunctionIds: [] };

function drive(approachM: number, dtS: number, params: MotorbikeParams = defaultMotorbike) {
  // All starts are well outside the choice zone. Never inject an arrival pose.
  expect(approachM).toBeGreaterThan(FINISH_TOLERANCE_M);
  let ride = initSteerRide(network, {
    segmentId: main.id,
    dir: 1,
    distM: main.lengthM - approachM,
    odometerM: 0,
    lateralM: 0,
    speedMps: params.maxSpeedMps,
    leanRad: 0,
  });
  const session = new SimSession(
    params,
    difficulties,
    new URLSearchParams('seed=1&weather=clear'),
    ride,
    {
      economy,
      network,
      trip,
      haGiangPois: {
        schemaVersion: 1,
        routeId: main.id,
        generatedAt: route.generatedAt,
        attribution: route.attribution,
        pois: [],
      },
    },
    route,
    { write: () => true },
  );
  const ctx: SteerRideContext = {
    network,
    dtS,
    params: session.params,
    assist: laneAssist[session.difficulty.id],
    roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
    gradeAt: (road, distM) => routeFrameAt(road.points, distM).grade,
    curvatureAt: (road, distM) => routeFrameAt(road.points, distM).curvaturePerM,
    offRoad: { groundElevM: () => 100 },
  };
  const ticks: {
    segmentId: string;
    remainingM: number;
    speedMps: number;
    busChoice: boolean;
    crossed: string[];
  }[] = [];
  function record(crossed: string[] = []) {
    ticks.push({
      segmentId: ride.segmentId,
      remainingM: ride.segmentId === main.id ? main.lengthM - ride.distM : -ride.distM,
      speedMps: ride.speedMps,
      busChoice: session.busChoice,
      crossed,
    });
  }
  record();
  function tick() {
    // Same order as World.propose/commit: pause guard, live session params,
    // steering input, real physics, then SimSession.commit. No position edits.
    if (session.paused) return;
    ctx.params = session.params;
    const road = network.segments.find((entry) => entry.id === ride.segmentId);
    if (road === undefined) throw new Error(`Missing simulated segment: ${ride.segmentId}`);
    const frame = routeFrameAt(road.points, ride.distM);
    const input = session.steering({ throttle: 1, brake: 0, steer: 0 });
    const result = stepSteerRide(ride, input, ctx);
    expect(result.surface).toBe('road');
    expect(result.impact).toBeNull();
    session.commit(ride, result.state, dtS, frame.grade * ride.dir, input.brake);
    ride = result.state;
    record(result.crossedJunctionIds);
  }
  function arrive() {
    const maxTicks = Math.ceil((approachM + 20) / (params.maxSpeedMps * SPEED_SCALE * dtS));
    for (let i = 0; i < maxTicks; i++) {
      tick();
      if (session.paused || ride.segmentId === loop.id) break;
    }
    const diagnostic = JSON.stringify({ dtS, approachM, ticks: ticks.slice(-8) });
    expect(session.busChoice, diagnostic).toBe(true);
    expect(session.paused, diagnostic).toBe(true);
    expect(ride.speedMps, diagnostic).toBe(0);
    expect(session.finished).toBe(false);
    expect(
      ticks.filter((entry) => !entry.busChoice).every((entry) => entry.segmentId === main.id),
      diagnostic,
    ).toBe(true);
    expect(useGameStore.getState()?.session.busChoice).toBe(true);
  }
  return {
    session,
    tick,
    arrive,
    ticks,
    get ride() {
      return ride;
    },
  };
}

afterEach(() => {
  useGameStore.setState(null, true);
});

it('matches the real main-end to loop-start junction and the maximum physics step', () => {
  expect(junction.attachments).toEqual(
    expect.arrayContaining([
      { segmentId: main.id, distM: main.lengthM },
      { segmentId: loop.id, distM: 0 },
    ]),
  );
  expect(MAX_STEP_S).toBe(0.1);
  expect(FINISH_TOLERANCE_M).toBe(5);
});

it.each([1 / 60, MAX_STEP_S])(
  'asks and stops before entering the loop from 200 m away at vmax, dt=%s',
  (dtS) => drive(200, dtS).arrive(),
);

// At default vmax the largest tick covers 5.01 m, leaving a very narrow phase
// that can skip the entire 5 m zone. Centre that gap, then sweep starting phase
// by 0..6 m in 0.5 m increments. The whole approach still uses real steps.
const strideM = defaultMotorbike.maxSpeedMps * SPEED_SCALE * MAX_STEP_S;
const approachTicks = Math.round(200 / strideM);
const phaseOriginM = approachTicks * strideM - (strideM - FINISH_TOLERANCE_M) / 2;
it.each(Array.from({ length: 13 }, (_, i) => i * 0.5))(
  'never misses the choice with starting phase offset %s m, dt=0.1',
  (offsetM) => drive(phaseOriginM + offsetM, MAX_STEP_S).arrive(),
);

it('asks when an Exciter crosses directly from 6 m before Meo Vac into the loop', () => {
  const exciter = bikes.find((entry) => entry.id === 'exciter');
  if (exciter === undefined) throw new Error('Missing Exciter motorbike');
  drive(6, MAX_STEP_S, exciter.params).arrive();
});

it('continues into Du Gia through real steps after answering, without asking every frame', () => {
  const run = drive(200, MAX_STEP_S);
  run.arrive();
  const stoppedOdometerM = run.ride.odometerM;
  run.tick();
  expect(run.ride.odometerM).toBe(stoppedOdometerM);
  expect(run.ride.speedMps).toBe(0);
  run.session.chooseContinue();
  expect(run.session.busChoice).toBe(false);
  expect(run.session.paused).toBe(false);
  // Starting from rest also checks the answer latch while still on the main
  // road, followed by many frames on the loop, without relocating the bike.
  for (let i = 0; i < 100; i++) {
    run.tick();
    expect(run.session.busChoice).toBe(false);
    expect(run.session.paused).toBe(false);
  }
  expect(run.ticks.some((entry) => entry.crossed.includes(junction.id))).toBe(true);
  expect(run.ride.segmentId).toBe(loop.id);
  expect(run.ride.distM).toBeGreaterThan(20);
  expect(run.session.loopVisited).toBe(true);
  expect(run.session.toSave().ride.loopVisited).toBe(true);
  expect(run.session.finished).toBe(false);
});
