import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parseRoadNetwork, type RoadNetwork } from '../network/schema.ts';
import { routeFrameAt } from '../world/route-frame.ts';
import { routeHeadingAt } from '../world/route-heading.ts';
import { sampleRouteAt } from '../world/route-sampling.ts';
import { SPEED_SCALE, type MotorbikeParams, type RideInput } from './motorbike.ts';
import {
  CRASH_MIN_SPEED_MPS,
  initSteerRide,
  OFFROAD_MAX_M,
  OFFROAD_SPEED_CAP_MPS,
  STEER_SHOULDER_M,
  stepSteerRide,
  WALL_SLOPE_DEG,
  type SteerRideContext,
  type SteerRideState,
} from './steer-ride.ts';

const DT = 1 / 60;
const HALF_WIDTH = 2.9;
const SHOULDER_LIMIT = HALF_WIDTH + STEER_SHOULDER_M;
const EDGE = SHOULDER_LIMIT + OFFROAD_MAX_M;
const DEG = Math.PI / 180;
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
const cruise: RideInput = {
  ...idle,
  throttle: params.dragDecelMps2 / (params.accelMps2 + params.dragDecelMps2),
};
type Ground = (x: number, y: number) => number;
type Step = ReturnType<typeof stepSteerRide>;
const flat: Ground = () => 100;
// Rise/run is tan(theta); travelling west measures the negative slope.
const eastSlope =
  (degrees: number): Ground =>
  (x) =>
    100 + Math.max(0, x - 100) * Math.tan(degrees * DEG);
const WALL_FOOT_Y = 20;
const wall: Ground = (_x, y) => 100 + Math.max(0, y - WALL_FOOT_Y) * Math.tan(40 * DEG);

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
    distM: 200,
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
function elevation(state: SteerRideState, ground: Ground): number {
  return ground(state.x, state.y);
}
function checkMotion(before: SteerRideState, after: SteerRideState): void {
  // Catches E1's snap back to the shoulder, independently of projection equality.
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThanOrEqual(
    Math.max(before.speedMps, after.speedMps) * SPEED_SCALE * DT + 0.05,
  );
}

// One numbered acceptance test per E2 requirement. No off-road implementation here.
describe('off-road steering acceptance', () => {
  it('1. absent offRoad preserves the E1 clamp, road/shoulder surfaces and null impact', () => {
    const net = straight();
    const ctx = context(net);
    for (const [lateral, surface] of [
      [0, 'road'],
      [3.5, 'shoulder'],
      [-3.5, 'shoulder'],
    ] as const) {
      const result = stepSteerRide(start(net, -lateral), idle, ctx);
      expect(result.state.lateralM).toBeCloseTo(lateral, 10);
      expect(result.surface).toBe(surface);
      expect(result.impact).toBeNull();
    }
    for (const north of [-10, 10]) {
      for (const result of run(start(net, north, 6), ctx, full, 1)) {
        expect(Math.abs(result.state.lateralM)).toBeLessThanOrEqual(SHOULDER_LIMIT + 1e-9);
        expect(result.surface).toBe('shoulder');
        expect(result.impact).toBeNull();
      }
    }
  });

  it('2. flat off-road permits travel beyond the shoulder and caps 15 m/s within 1.5 seconds', () => {
    const net = straight();
    expect(OFFROAD_SPEED_CAP_MPS).toBe(25 / 3.6);
    const results = run(start(net, 10, 15), context(net, flat), full, 3);
    for (const [i, result] of results.entries()) {
      expect(result.surface).toBe('offroad');
      expect(Math.abs(result.state.lateralM)).toBeGreaterThan(SHOULDER_LIMIT);
      if (i + 1 >= 1.5 / DT) {
        expect(result.state.speedMps).toBeLessThanOrEqual(OFFROAD_SPEED_CAP_MPS + 0.01);
      }
    }
  });

  it('3. 10 degree uphill accelerates above 3 m/s within the cap and gains elevation', () => {
    const net = straight();
    const ground = eastSlope(10);
    const initial = start(net, 15, 0, Math.PI / 2);
    const results = run(initial, context(net, ground), full, 5);
    for (const result of results) {
      expect(result.state.speedMps).toBeLessThanOrEqual(OFFROAD_SPEED_CAP_MPS + 0.01);
      expect(result.surface).toBe('offroad');
    }
    expect(results.at(-1)!.state.speedMps).toBeGreaterThan(3);
    expect(elevation(results.at(-1)!.state, ground)).toBeGreaterThan(elevation(initial, ground));
  });

  it('4. 20 degree uphill crawls at 0.3..2.5 m/s and gains elevation', () => {
    const net = straight();
    const ground = eastSlope(20);
    const initial = start(net, 15, 0, Math.PI / 2);
    const results = run(initial, context(net, ground), full, 5);
    const final = results.at(-1)!.state;
    expect(final.speedMps).toBeGreaterThan(0.3);
    expect(final.speedMps).toBeLessThanOrEqual(2.5);
    expect(elevation(final, ground)).toBeGreaterThan(elevation(initial, ground));
    expect(results.every((r) => r.surface === 'offroad')).toBe(true);
  });

  it('5. 20 degree downhill slides from rest without throttle and full brake reduces speed', () => {
    const net = straight();
    const ground = eastSlope(20);
    const initial = start(net, 15, 0, -Math.PI / 2);
    const ctx = context(net, ground);
    const sliding = run(initial, ctx, idle, 2).at(-1)!.state;
    const braking = run(initial, ctx, { ...idle, brake: 1 }, 2).at(-1)!.state;
    expect(sliding.speedMps).toBeGreaterThan(0.5);
    expect(elevation(sliding, ground)).toBeLessThan(elevation(initial, ground));
    expect(braking.speedMps).toBeLessThan(sliding.speedMps);
  });

  it('6. a 40 degree wall blocks a 1.5 m/s approach without impact or climbing over 0.3 m', () => {
    const net = straight();
    expect(CRASH_MIN_SPEED_MPS).toBe(8 / 3.6);
    expect(WALL_SLOPE_DEG).toBe(35);
    expect(1.5).toBeLessThan(CRASH_MIN_SPEED_MPS);
    // Flat at y=19.9; the one-metre forward sample encounters the wall at y=20.
    const initial = start(net, WALL_FOOT_Y - 0.1, 1.5);
    const results = run(initial, context(net, wall), cruise, 0.5);
    let previous = initial;
    for (const result of results) {
      expect(result.impact).toBeNull();
      expect(elevation(result.state, wall) - 100).toBeLessThanOrEqual(0.3);
      checkMotion(previous, result.state);
      previous = result.state;
    }
    expect(results.some((r) => r.state.speedMps === 0)).toBe(true);
    expect(results.at(-1)!.state.speedMps).toBe(0);
  });

  it('7. a 6 m/s wall approach emits exactly one impact with approach speed and stops immediately', () => {
    const net = straight();
    let current = start(net, WALL_FOOT_Y - 2, 6);
    const ctx = context(net, wall);
    const impacts: NonNullable<Step['impact']>[] = [];
    let stepsAfterImpact = 0;
    for (let i = 0; i < 2 / DT; i++) {
      const previous = current;
      const alreadyHit = impacts.length > 0;
      // Coast after the collision so no second deliberate acceleration is introduced.
      const result = stepSteerRide(current, impacts.length === 0 ? cruise : idle, ctx);
      current = result.state;
      if (result.impact !== null) {
        impacts.push(result.impact);
        expect(result.impact.kind).toBe('wall');
        // The one-metre probe may stop the bike just before the physical wall foot.
        expect(current.y).toBeGreaterThanOrEqual(WALL_FOOT_Y - 1);
        expect(current.y).toBeLessThanOrEqual(WALL_FOOT_Y + 0.3 / Math.tan(40 * DEG));
        expect(Math.abs(result.impact.speedMps - previous.speedMps)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(result.impact.speedMps - 6)).toBeLessThanOrEqual(0.5);
        expect(current.speedMps).toBe(0);
        expect(elevation(current, wall) - 100).toBeLessThanOrEqual(0.3);
      }
      if (impacts.length > 0) expect(current.speedMps).toBe(0);
      if (alreadyHit) {
        stepsAfterImpact++;
        expect(result.impact).toBeNull();
      }
    }
    expect(impacts).toHaveLength(1);
    expect(stepsAfterImpact).toBeGreaterThan(0);
  });

  it('8. brush slows the last 5 m to half cap and stops at the 50 m edge without a crash', () => {
    const net = straight();
    expect(OFFROAD_MAX_M).toBe(50);
    const results = run(start(net, 10), context(net, flat), full, 20);
    let brushSteps = 0;
    for (const result of results) {
      const lateral = Math.abs(result.state.lateralM);
      expect(lateral).toBeLessThanOrEqual(EDGE + 1e-9);
      expect(result.impact).toBeNull();
      if (lateral >= EDGE - 5) {
        brushSteps++;
        expect(result.state.speedMps).toBeLessThanOrEqual(OFFROAD_SPEED_CAP_MPS / 2 + 1e-9);
      }
    }
    expect(brushSteps).toBeGreaterThan(0);
    const final = results.at(-1)!.state;
    expect(Math.abs(final.lateralM)).toBeCloseTo(EDGE, 1);
    expect(final.speedMps).toBeLessThan(0.05);
  });

  it('9. actual steering returns from 15 m off-road, then road throttle exceeds the off-road cap', () => {
    const net = straight();
    const ctx = context(net, flat);
    let current = start(net, 15, 2, Math.PI / 2);
    // Return at 2 m/s using a deterministic look-ahead controller and real steer inputs.
    // Keeping a small turn radius here avoids making re-entry depend on high-speed handling.
    const first = stepSteerRide(current, cruise, ctx);
    expect(first.surface).toBe('offroad');
    expect(Math.abs(first.state.lateralM)).toBeGreaterThan(SHOULDER_LIMIT);
    current = first.state;
    let alignedOnRoad = false;
    for (let i = 0; i < 20 / DT; i++) {
      const target = Math.atan2(6, -current.y);
      const error = Math.atan2(
        Math.sin(target - current.headingRad),
        Math.cos(target - current.headingRad),
      );
      const steer = Math.max(-1, Math.min(1, error * 2));
      const result = stepSteerRide(current, { ...cruise, steer }, ctx);
      current = result.state;
      if (
        result.surface === 'road' &&
        Math.abs(current.y) < 0.05 &&
        Math.abs(current.headingRad - Math.PI / 2) < 0.01
      ) {
        alignedOnRoad = true;
        break;
      }
    }
    expect(alignedOnRoad).toBe(true);
    // Re-enable E1 lane assist after re-entry and hold full throttle on the road for 5 s.
    const onRoad = run(current, { ...ctx, assist: 1 }, full, 5);
    expect(onRoad).toHaveLength(300);
    for (const result of onRoad) {
      expect(result.surface).toBe('road');
      expect(Math.abs(result.state.lateralM)).toBeLessThanOrEqual(HALF_WIDTH);
    }
    expect(onRoad.at(-1)!.state.speedMps).toBeGreaterThan(OFFROAD_SPEED_CAP_MPS + 1);
  });

  it('10. random off-road steering keeps finite, continuous poses consistent with directed projection', () => {
    const net = straight();
    const ctx = context(net, flat);
    const road = net.segments[0]!;
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 45, noNaN: true }),
        fc.double({ min: 0, max: 8, noNaN: true }),
        fc.array(fc.double({ min: -1, max: 1, noNaN: true }), { minLength: 60, maxLength: 120 }),
        (beyondShoulder, speed, steers) => {
          let current = start(net, SHOULDER_LIMIT + beyondShoulder, speed);
          for (const steer of steers) {
            const previous = current;
            const result = stepSteerRide(current, { ...full, steer }, ctx);
            current = result.state;
            const point = sampleRouteAt(road.points, current.distM);
            const h =
              routeHeadingAt(road.points, current.distM) + (current.dir === -1 ? Math.PI : 0);
            expect(
              Math.hypot(
                current.x - (point.x + current.lateralM * Math.cos(h)),
                current.y - (point.y - current.lateralM * Math.sin(h)),
              ),
            ).toBeLessThan(0.05);
            expect(Math.abs(current.lateralM)).toBeLessThanOrEqual(EDGE + 1e-9);
            expect(current.distM).toBeGreaterThanOrEqual(0);
            expect(current.distM).toBeLessThanOrEqual(road.lengthM);
            expect(
              [
                current.x,
                current.y,
                current.distM,
                current.lateralM,
                current.speedMps,
                current.headingRad,
                current.leanRad,
                current.odometerM,
              ].every(Number.isFinite),
            ).toBe(true);
            if (Math.abs(current.lateralM) > SHOULDER_LIMIT) {
              expect(result.surface).toBe('offroad');
              // Entering off-road fast decelerates over time (case 2); it never speeds up past the cap.
              expect(current.speedMps).toBeLessThanOrEqual(
                Math.max(OFFROAD_SPEED_CAP_MPS, previous.speedMps) + 0.01,
              );
            }
            checkMotion(previous, current);
          }
        },
      ),
      { numRuns: 40, seed: 22210, examples: [[20, 4, Array.from({ length: 60 }, () => 0)]] },
    );
  });

  it('11. identical off-road inputs produce deep-equal state and complete result sequences', () => {
    const net = straight();
    const inputs = Array.from({ length: 180 }, (_, i): RideInput => ({
      throttle: i < 120 ? 0.5 : 0,
      brake: i >= 150 ? 0.2 : 0,
      steer: Math.sin(i / 20) * 0.3,
    }));
    const sequence = (): Step[] => {
      let current = start(net, 15, 2, Math.PI / 2);
      const ctx = context(net, eastSlope(10));
      return inputs.map((input) => {
        const result = stepSteerRide(current, input, ctx);
        current = result.state;
        return result;
      });
    };
    const first = sequence();
    const second = sequence();
    expect(first).toHaveLength(inputs.length);
    expect(second.map((r) => r.state)).toEqual(first.map((r) => r.state));
    expect(second).toEqual(first);
    // Determinism must exercise off-road travel rather than the legacy shoulder clamp.
    expect(first[0]!.surface).toBe('offroad');
    expect(Math.abs(first[0]!.state.lateralM)).toBeGreaterThan(SHOULDER_LIMIT);
    expect(first.at(-1)!.state.odometerM).toBeGreaterThan(first[0]!.state.odometerM);
  });

  it('12. NaN and either infinity from groundElevM throw RangeError, including ahead samples', () => {
    const net = straight();
    const initial = start(net, 15, 1);
    for (const invalid of [NaN, Infinity, -Infinity]) {
      expect(() =>
        stepSteerRide(
          initial,
          full,
          context(net, () => invalid),
        ),
      ).toThrow(RangeError);
      // Current point is finite; the 1 m forward sample alone is invalid.
      const invalidAhead: Ground = (_x, y) => (y > initial.y + 0.5 ? invalid : 100);
      expect(() => stepSteerRide(initial, full, context(net, invalidAhead))).toThrow(RangeError);
    }
  });
});
