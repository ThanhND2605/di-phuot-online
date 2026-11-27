import { describe, expect, it } from 'vitest';
import { parseRoadNetwork, type RoadNetwork } from '../network/schema.ts';
import { routeFrameAt } from '../world/route-frame.ts';
import { routeHeadingAt } from '../world/route-heading.ts';
import { sampleRouteAt } from '../world/route-sampling.ts';
import type { MotorbikeParams, RideInput } from './motorbike.ts';
import {
  CLIFF_DROP_M,
  CLIFF_DROP_RUN_M,
  CLIFF_SLOPE_DEG,
  CLIFF_WARN_M,
  cliffAhead,
  initSteerRide,
  rescueToRoad,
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
const cliff: Ground = (_x, y) => (y > 20 ? 100 - (y - 20) * 10 : 100);
const gentle: Ground = (_x, y) => (y > 10 ? 100 - (y - 10) * Math.tan((25 * Math.PI) / 180) : 100);
const EDGE_Y = 18.5;
// The drop criterion first holds past y = 18.3; 0.25 m sampling from a moving origin
// places the detected edge anywhere in (18.3, 18.55].
const EDGE_MAX_Y = 18.55;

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
    distM: 1000,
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
function cliffContext(net: RoadNetwork, mode: 'barrier' | 'fall'): SteerRideContext {
  return { ...context(net), offRoad: { groundElevM: cliff, cliff: mode } };
}
function last(results: Step[]): SteerRideState {
  const result = results.at(-1);
  if (!result) throw new Error('Expected at least one step');
  return result.state;
}
function expectStoppedAtEdge(state: SteerRideState): void {
  expect(state.y).toBeGreaterThanOrEqual(18.3 - 0.3);
  expect(state.y).toBeLessThanOrEqual(EDGE_MAX_Y);
  expect(state.speedMps).toBe(0);
}
function expectSingleFall(initial: SteerRideState, ctx: SteerRideContext, speed: number): void {
  let current = initial;
  let hits = 0;
  for (let i = 0; i < 300; i++) {
    const previous = current;
    const result = stepSteerRide(current, idle, ctx);
    current = result.state;
    if (result.impact) {
      hits++;
      expect(result.impact.kind).toBe('fall');
      expect(result.impact.speedMps).toBeGreaterThan(0);
      expect(Math.abs(result.impact.speedMps - speed)).toBeLessThanOrEqual(0.5);
      // No throttle/brake on the flat approach: speed loses only E2 passive drag.
      expect(Math.abs(result.impact.speedMps - previous.speedMps)).toBeLessThanOrEqual(0.01);
      expectStoppedAtEdge(current);
      for (const after of run(current, ctx, idle, 1)) {
        expect(after.impact).toBeNull();
        expectStoppedAtEdge(after.state);
      }
      break;
    }
  }
  expect(hits).toBe(1);
}

describe('T22E-4 cliff acceptance', () => {
  it('1. cliffAhead finds the first 0.25 m sample at 6.5 m, with null controls', () => {
    expect([CLIFF_DROP_M, CLIFF_DROP_RUN_M, CLIFF_SLOPE_DEG, CLIFF_WARN_M]).toEqual([3, 2, 40, 5]);
    // Independent fixture arithmetic: >3 m excludes y=18.25 (2.5 m drop).
    expect(cliff(1000, 18.25) - cliff(1000, 20.25)).toBe(2.5);
    expect(cliff(1000, 18.5) - cliff(1000, 20.5)).toBe(5);
    const distance = cliffAhead(cliff, 1000, 12, 0, 10);
    if (distance === null) throw new Error('Expected cliff ahead');
    expect(Math.abs(distance - 6.5)).toBeLessThanOrEqual(0.01);
    expect(cliffAhead(cliff, 1000, 12, Math.PI, 10)).toBeNull();
    expect(cliffAhead(gentle, 1000, 12, 0, 10)).toBeNull();
    expect(cliffAhead(cliff, 1000, 12, 0, 6.25)).toBeNull();
    expect(cliffAhead(cliff, 1000, 18.5, 0, 0)).toBe(0);
  });

  it('1. nonfinite inputs or ground samples throw RangeError', () => {
    for (const invalid of [NaN, Infinity, -Infinity]) {
      for (let field = 0; field < 4; field++) {
        const args: [number, number, number, number] = [1000, 12, 0, 10];
        args[field] = invalid;
        expect(() => cliffAhead(cliff, ...args)).toThrow(RangeError);
      }
      expect(() => cliffAhead(() => invalid, 1000, 12, 0, 10)).toThrow(RangeError);
      expect(() => cliffAhead((_x, y) => (y > 12 ? invalid : 100), 1000, 12, 0, 10)).toThrow(
        RangeError,
      );
    }
  });

  it('2. hazard warns 4.5 m ahead only with cliff enabled and off-road', () => {
    const net = straight();
    const pose = start(net, 14);
    const result = stepSteerRide(pose, idle, cliffContext(net, 'fall'));
    if (!result.hazard) throw new Error('Expected cliff warning');
    expect(result.hazard.kind).toBe('cliff');
    expect(Math.abs(result.hazard.distM - 4.5)).toBeLessThanOrEqual(0.3);
    expect(stepSteerRide(pose, idle, context(net, cliff)).hazard).toBeNull();
    expect(stepSteerRide(start(net, 0), idle, cliffContext(net, 'fall')).hazard).toBeNull();
  });

  it('3. barrier stops within 0.3 m before edge, never impacts and permits turning away', () => {
    const net = straight();
    const ctx = cliffContext(net, 'barrier');
    const results = run(start(net, 12, 6), ctx, full, 5);
    for (const result of results) {
      expect(result.state.y).toBeLessThanOrEqual(EDGE_MAX_Y);
      expect(result.impact).toBeNull();
    }
    let current = last(results);
    expectStoppedAtEdge(current);
    const stoppedY = current.y;
    // At rest pivot is 0.8 rad/s: 236 frames turn just over pi radians.
    for (const result of run(current, ctx, { ...idle, steer: 1 }, 236 * DT)) {
      expect(result.impact).toBeNull();
      expect(result.state.y).toBeLessThanOrEqual(EDGE_MAX_Y);
      current = result.state;
    }
    expect(Math.cos(current.headingRad)).toBeLessThan(-0.99);
    const leaving = run(current, ctx, full, 2);
    for (const result of leaving) expect(result.impact).toBeNull();
    expect(last(leaving).y).toBeLessThan(stoppedY - 1);
  });

  it('4. fall coasting from 6 m/s emits exactly one fall and stays stopped for 60 steps', () => {
    const net = straight();
    expectSingleFall(start(net, 12, 6), cliffContext(net, 'fall'), 6);
  });

  it('5. fall at 0.5 m/s still impacts once; stationary at edge never impacts', () => {
    const net = straight();
    const ctx = cliffContext(net, 'fall');
    // Start near the edge: passive drag would stop a 0.5 m/s bike from y=12.
    expectSingleFall(start(net, 18.25, 0.5), ctx, 0.5);
    for (const result of run(start(net, EDGE_Y), ctx, idle, 2)) {
      expect(result.impact).toBeNull();
      expect(result.state.speedMps).toBe(0);
      expect(result.state.y).toBeCloseTo(EDGE_Y, 9);
    }
  });

  it('6. absent cliff preserves E2 motion across the fixture without a fall impact', () => {
    const net = straight();
    const results = run(start(net, 12, 6), context(net, cliff), idle, 5);
    for (const result of results) {
      expect(result.impact?.kind === 'fall').toBe(false);
      expect(result.hazard).toBeNull();
    }
    expect(last(results).y).toBeGreaterThan(20);
  });

  it('7. rescueToRoad keeps chainage/direction/odometer and projects to the signed 2.4 m edge', () => {
    const net = straight();
    const road = net.segments[0];
    if (!road) throw new Error('Expected main road');
    // Flat fixture, initialized with dir=1 and lateralM=-15 as specified.
    const north = start(net, 15, 6);
    expect(flat(north.x, north.y)).toBe(100);
    for (const dir of [1, -1] as const) {
      for (const lateralM of [-15, 15, 0]) {
        const initial = initSteerRide(net, { ...north, dir, lateralM });
        const rescued = rescueToRoad(initial, net, HALF_WIDTH);
        const lateral = (Math.sign(lateralM) || 1) * 2.4;
        expect(rescued.lateralM).toBeCloseTo(lateral, 9);
        expect(rescued.speedMps).toBe(0);
        for (const field of ['segmentId', 'distM', 'dir', 'odometerM'] as const) {
          expect(rescued[field]).toBe(initial[field]);
        }
        const heading = routeHeadingAt(road.points, initial.distM) + (dir === -1 ? Math.PI : 0);
        const headingError = Math.atan2(
          Math.sin(rescued.headingRad - heading),
          Math.cos(rescued.headingRad - heading),
        );
        expect(Math.abs(headingError)).toBeLessThanOrEqual(1e-9);
        const point = sampleRouteAt(road.points, initial.distM);
        expect(
          Math.hypot(
            rescued.x - (point.x + lateral * Math.cos(heading)),
            rescued.y - (point.y - lateral * Math.sin(heading)),
          ),
        ).toBeLessThanOrEqual(0.05);
      }
    }
  });

  it('8. both cliff options produce deep-equal state and complete result sequences', () => {
    const net = straight();
    for (const mode of ['barrier', 'fall'] as const) {
      const sequence = () =>
        run(start(net, 12, 6), cliffContext(net, mode), mode === 'barrier' ? full : idle, 5);
      const first = sequence();
      const second = sequence();
      expect(first).toHaveLength(300);
      expect(second.map((result) => result.state)).toEqual(first.map((result) => result.state));
      expect(second).toEqual(first);
      expect(first[0]?.surface).toBe('offroad');
    }
  });
});
