import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parseRoadNetwork, type RoadNetwork } from '../network/schema.ts';
import { routeFrameAt } from '../world/route-frame.ts';
import { SPEED_SCALE, type MotorbikeParams, type RideInput } from './motorbike.ts';
import { BIKE_RADIUS_M, CORN_MAX_SPEED_MPS, type Obstacle } from './obstacles.ts';
import {
  CRASH_MIN_SPEED_MPS,
  initSteerRide,
  stepSteerRide,
  type SteerRideContext,
  type SteerRideState,
} from './steer-ride.ts';

const DT = 1 / 60;
const HALF_WIDTH = 2.9;
const params: MotorbikeParams = {
  maxSpeedMps: 20,
  accelMps2: 4,
  brakeDecelMps2: 8,
  dragDecelMps2: 0.4,
  gradeSpeedFactor: 2,
  steerRateMps: 3,
  maxLeanRad: 0.7,
  leanRatePerS: 5,
};
const idle: RideInput = { throttle: 0, brake: 0, steer: 0 };
const full: RideInput = { ...idle, throttle: 1 };
type Ground = (x: number, y: number) => number;
type Step = ReturnType<typeof stepSteerRide>;
const flat: Ground = () => 100;

// Helpers copied from steer-ride.offroad.test.ts; only spawn chainage changes to 500.
function straight(): RoadNetwork {
  // Same 0..2000 m eastbound main, level elevation and 10 m sampling as E1.
  return parseRoadNetwork({
    schemaVersion: 1,
    id: 'steer-network',
    name: 'Synthetic steering network',
    attribution: ['Synthetic test data'],
    generatedAt: '2026-01-01T00:00:00Z',
    origin: { lat: 0, lon: 0 },
    junctions: [],
    segments: [
      {
        id: 'main',
        name: 'main',
        lengthM: 2000,
        stops: [],
        points: Array.from({ length: 201 }, (_, i) => ({
          x: i * 10,
          y: 0,
          lat: 0,
          lon: (i * 10) / 111_320,
          elevM: 100,
          distM: i * 10,
        })),
      },
    ],
  });
}
function context(net: RoadNetwork, ground?: Ground): SteerRideContext {
  return {
    network: net,
    dtS: DT,
    roadHalfWidthM: HALF_WIDTH,
    params,
    assist: 0,
    gradeAt: (road, dist) => routeFrameAt(road.points, dist).grade,
    curvatureAt: (road, dist) => routeFrameAt(road.points, dist).curvaturePerM,
    ...(ground === undefined ? {} : { offRoad: { groundElevM: ground } }),
  };
}
function start(net: RoadNetwork, northM: number, speedMps = 0, headingRad = 0): SteerRideState {
  // Eastbound right is south: negative lateral places the bike north of the road.
  const pose = initSteerRide(net, {
    segmentId: 'main',
    distM: 500,
    dir: 1,
    lateralM: -northM,
    odometerM: 123,
    speedMps,
    leanRad: 0,
  });
  return { ...pose, headingRad };
}
function run(
  initial: SteerRideState,
  ctx: SteerRideContext,
  input: RideInput,
  seconds: number,
): Step[] {
  let current = { ...initial };
  return Array.from({ length: Math.round(seconds / DT) }, () => {
    const result = stepSteerRide(current, input, ctx);
    current = result.state;
    return result;
  });
}

const tree: Obstacle = { shape: 'circle', kind: 'tree', x: 530, y: 10, radiusM: 0.3 };
function obstacleContext(net: RoadNetwork, obstacles: readonly Obstacle[]): SteerRideContext {
  return { ...context(net, flat), obstacles: () => obstacles };
}
function initial(net: RoadNetwork): SteerRideState {
  return start(net, 10, 6, Math.PI / 2);
}
function last(results: Step[]): Step {
  const result = results.at(-1);
  if (!result) throw new Error('Expected a nonempty simulation');
  return result;
}
function circleClearance(
  state: SteerRideState,
  obstacle: Extract<Obstacle, { shape: 'circle' }>,
): number {
  return Math.hypot(state.x - obstacle.x, state.y - obstacle.y) - obstacle.radiusM - BIKE_RADIUS_M;
}

// One numbered acceptance test per E6 simulation requirement.
describe('E6 scenery collision acceptance', () => {
  it('9. head-on tree emits one wall impact, stops at contact, and stays stopped for 60 idle steps', () => {
    const net = straight();
    const ctx = obstacleContext(net, [tree]);
    let current = initial(net);
    let impacts = 0;
    for (let i = 0; i < 3 / DT; i++) {
      const previous = current;
      const result = stepSteerRide(current, idle, ctx);
      current = result.state;
      expect(circleClearance(current, tree)).toBeGreaterThanOrEqual(-0.01);
      if (result.impact !== null) {
        impacts++;
        expect(result.impact.kind).toBe('wall');
        if (result.impact.kind !== 'wall') throw new Error('Expected wall impact');
        expect(result.impact.hit).toBe('tree');
        expect(Math.abs(result.impact.speedMps - previous.speedMps)).toBeLessThanOrEqual(0.3);
        expect(current.speedMps).toBe(0);
        expect(circleClearance(current, tree)).toBeGreaterThanOrEqual(-1e-9);
        expect(circleClearance(current, tree)).toBeLessThanOrEqual(0.01);
        expect(Math.abs(current.x - 529.2)).toBeLessThanOrEqual(0.01);
        for (const after of run(current, ctx, idle, 1)) {
          expect(after.impact).toBeNull();
          expect(after.state.speedMps).toBe(0);
          expect(circleClearance(after.state, tree)).toBeGreaterThanOrEqual(-0.01);
        }
      }
      if (impacts > 0) expect(current.speedMps).toBe(0);
    }
    expect(impacts).toBe(1);
  });

  it('10. glancing tree loses only normal energy, takes the closest tangent and passes within 3 s', () => {
    const net = straight();
    const grazing: Obstacle = { ...tree, y: 10.78 };
    const ctx = obstacleContext(net, [grazing]);
    const a = Math.sqrt(1 - (0.78 / 0.8) ** 2);
    expect(6 * a).toBeLessThan(CRASH_MIN_SPEED_MPS);
    let current = initial(net);
    let contacts = 0;
    for (let i = 0; i < 3 / DT; i++) {
      const previous = current;
      const result = stepSteerRide(current, idle, ctx);
      current = result.state;
      expect(result.impact).toBeNull();
      expect(circleClearance(current, grazing)).toBeGreaterThanOrEqual(-0.01);
      if (previous.speedMps - current.speedMps > 0.05) {
        contacts++;
        expect(Math.abs(current.speedMps - previous.speedMps * (1 - a * a))).toBeLessThanOrEqual(
          0.05,
        );
        expect(Math.abs(current.x - (530 - Math.sqrt(0.8 ** 2 - 0.78 ** 2)))).toBeLessThanOrEqual(
          0.01,
        );
        expect(Math.abs(current.y - 10)).toBeLessThanOrEqual(0.01);
        const nx = (current.x - grazing.x) / 0.8;
        const ny = (current.y - grazing.y) / 0.8;
        expect(
          Math.abs(Math.sin(current.headingRad) * nx + Math.cos(current.headingRad) * ny),
        ).toBeLessThanOrEqual(0.02);
        expect(Math.sin(current.headingRad)).toBeGreaterThan(0);
        expect(Math.hypot(current.x - previous.x, current.y - previous.y)).toBeLessThanOrEqual(
          previous.speedMps * SPEED_SCALE * DT + 1e-9,
        );
      }
    }
    expect(contacts).toBe(1);
    expect(current.x).toBeGreaterThan(531);
  });

  it('11. houses, rocks and terraces report their respective wall hit kind', () => {
    const net = straight();
    const house: Obstacle = {
      shape: 'box',
      kind: 'house',
      x: 530,
      y: 10,
      halfWidthM: 3,
      halfLengthM: 4,
      headingRad: 0,
    };
    const rock: Obstacle = { ...tree, kind: 'rock', radiusM: 2 };
    const terrace: Obstacle = { ...house, kind: 'terrace' };
    for (const obstacle of [house, rock, terrace]) {
      const results = run(initial(net), obstacleContext(net, [obstacle]), idle, 3);
      const hits = results.filter((result) => result.impact !== null);
      expect(hits).toHaveLength(1);
      const hit = hits[0];
      if (!hit || !hit.impact || hit.impact.kind !== 'wall') throw new Error('Expected wall hit');
      expect(hit.impact.hit).toBe(obstacle.kind);
      expect(hit.state.speedMps).toBe(0);
    }
  });

  it('12. corn caps every inside step without impact and accelerates again within 3 s after exit', () => {
    const net = straight();
    const corn: Obstacle = {
      shape: 'box',
      kind: 'corn',
      x: 545,
      y: 10,
      halfWidthM: 5,
      halfLengthM: 5,
      headingRad: 0,
    };
    expect(CORN_MAX_SPEED_MPS).toBe(12 / 3.6);
    let current = initial(net);
    const ctx = obstacleContext(net, [corn]);
    let insideSteps = 0;
    let exit: SteerRideState | null = null;
    // x=540 entry and x=550 exit; allow enough time at 3.33 m/s (world 10 m/s).
    for (let i = 0; i < 8 / DT; i++) {
      const result = stepSteerRide(current, full, ctx);
      current = result.state;
      expect(result.impact).toBeNull();
      // Independent footprint check so a faulty insideObstacle cannot mask the speed failure.
      if (Math.abs(current.x - 545) <= 5 && Math.abs(current.y - 10) <= 5) {
        insideSteps++;
        expect(current.speedMps).toBeLessThanOrEqual(CORN_MAX_SPEED_MPS + 1e-9);
      }
      if (current.x > 550.5) {
        exit = current;
        break;
      }
    }
    expect(insideSteps).toBeGreaterThan(0);
    if (!exit) throw new Error('Expected to leave corn');
    const after = run(exit, ctx, full, 3);
    for (const result of after) expect(result.impact).toBeNull();
    expect(after.some((result) => result.state.speedMps > CORN_MAX_SPEED_MPS)).toBe(true);
  });

  it('13. empty provider preserves results; absent offRoad ignores the provider even on-road', () => {
    const net = straight();
    const ctx = context(net, flat);
    expect(run(initial(net), { ...ctx, obstacles: () => [] }, full, 3)).toEqual(
      run(initial(net), ctx, full, 3),
    );
    let queries = 0;
    const noOffRoad: SteerRideContext = {
      ...context(net),
      obstacles: () => {
        queries++;
        return [{ ...tree, y: 0 }];
      },
    };
    const onRoad = start(net, 0, 6, Math.PI / 2);
    const results = run(onRoad, noOffRoad, full, 3);
    expect(results).toEqual(run(onRoad, context(net), full, 3));
    for (const result of results) expect(result.impact).toBeNull();
    expect(last(results).state.x).toBeGreaterThan(531);
    expect(queries).toBe(0);
  });

  it('14. a bike starting inside a tree can leave over 5 m east within 2 s', () => {
    const net = straight();
    const spawn = initial(net);
    const containing: Obstacle = { ...tree, x: spawn.x, y: spawn.y };
    const results = run(spawn, obstacleContext(net, [containing]), full, 2);
    for (const result of results) expect(result.impact).toBeNull();
    expect(last(results).state.x - spawn.x).toBeGreaterThan(5);
  });

  it('15. identical obstacle inputs produce deep-equal complete result sequences', () => {
    const net = straight();
    const ctx = obstacleContext(net, [tree]);
    const first = run(initial(net), ctx, idle, 3);
    const second = run(initial(net), ctx, idle, 3);
    expect(first).toHaveLength(180);
    expect(second).toEqual(first);
  });

  it('16. seeded random circles cannot be penetrated and speeds remain finite and nonnegative', () => {
    const net = straight();
    const finite = (min: number, max: number) => fc.double({ min, max, noNaN: true });
    const circleArb = fc.record({
      shape: fc.constant('circle' as const),
      kind: fc.constantFrom('tree' as const, 'house' as const, 'rock' as const, 'terrace' as const),
      x: finite(505, 560),
      y: finite(0, 20),
      radiusM: finite(0.2, 2),
    });
    fc.assert(
      fc.property(
        fc.array(circleArb, { minLength: 0, maxLength: 15 }),
        finite(0, 6.5),
        finite(Math.PI / 3, (2 * Math.PI) / 3),
        fc.boolean(),
        (obstacles, speed, heading, throttle) => {
          const spawn = start(net, 10, speed, heading);
          // x >= 505 and radius+0.5 <= 2.5: start x=500 is outside every inflation.
          for (const obstacle of obstacles)
            expect(circleClearance(spawn, obstacle)).toBeGreaterThan(0);
          for (const result of run(
            spawn,
            obstacleContext(net, obstacles),
            throttle ? full : idle,
            3,
          )) {
            expect(Number.isFinite(result.state.speedMps)).toBe(true);
            expect(result.state.speedMps).toBeGreaterThanOrEqual(0);
            for (const obstacle of obstacles) {
              expect(circleClearance(result.state, obstacle)).toBeGreaterThanOrEqual(-0.01);
            }
          }
        },
      ),
      {
        seed: 66016,
        numRuns: 50,
        examples: [
          [[{ shape: 'circle', kind: 'tree', x: 530, y: 10, radiusM: 0.3 }], 6, Math.PI / 2, false],
        ],
      },
    );
  });
});
