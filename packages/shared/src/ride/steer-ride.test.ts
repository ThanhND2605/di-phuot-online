import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parseRoadNetwork, type NetworkSegment, type RoadNetwork } from '../network/schema.ts';
import { directedSampleAt, routeFrameAt } from '../world/route-frame.ts';
import { routeHeadingAt } from '../world/route-heading.ts';
import { sampleRouteAt } from '../world/route-sampling.ts';
import { SPEED_SCALE, stepRide, type MotorbikeParams, type RideInput } from './motorbike.ts';
import type { NetRideState } from './network-ride.ts';
import {
  initSteerRide,
  minTurnRadiusM,
  STEER_SHOULDER_M,
  stepSteerRide,
  type SteerRideContext,
  type SteerRideState,
} from './steer-ride.ts';

const DT = 1 / 60;
const HALF_WIDTH = 2.9;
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
// Solve throttle * accel - (1 - throttle) * drag = 0 on level ground.
const cruise: RideInput = {
  ...idle,
  throttle: params.dragDecelMps2 / (params.accelMps2 + params.dragDecelMps2),
};
// Positive steer is right in stepRide/RiderModel; full left has magnitude one.
const LEFT = -1;
const wrap = (angle: number): number => {
  const result = Math.atan2(Math.sin(angle), Math.cos(angle));
  return result <= -Math.PI ? Math.PI : result;
};
const angleError = (a: number, b: number): number => Math.abs(wrap(a - b));
const separation = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

// Densify every polyline leg to <= 10 m; distance is actual chord length.
function segment(id: string, vertices: [number, number][]): NetworkSegment {
  const points: NetworkSegment['points'] = [];
  let distM = 0;
  for (let leg = 1; leg < vertices.length; leg++) {
    const [x, y] = vertices[leg - 1]!;
    const [endX, endY] = vertices[leg]!;
    const length = Math.hypot(endX - x, endY - y);
    const count = Math.ceil(length / 10);
    for (let i = leg === 1 ? 0 : 1; i <= count; i++) {
      const px = x + ((endX - x) * i) / count;
      const py = y + ((endY - y) * i) / count;
      points.push({
        x: px,
        y: py,
        lat: py / 111_320,
        lon: px / 111_320,
        elevM: 100,
        distM: distM + (length * i) / count,
      });
    }
    distM += length;
  }
  return { id, name: id, lengthM: distM, points, stops: [] };
}

function network(
  segments: NetworkSegment[],
  junctions: RoadNetwork['junctions'] = [],
): RoadNetwork {
  return parseRoadNetwork({
    schemaVersion: 1,
    id: 'steer-network',
    name: 'Synthetic steering network',
    attribution: ['Synthetic test data'],
    generatedAt: '2026-01-01T00:00:00Z',
    origin: { lat: 0, lon: 0 },
    segments,
    junctions,
  });
}
function straight(): RoadNetwork {
  return network([
    segment('main', [
      [0, 0],
      [2000, 0],
    ]),
  ]);
}
function arc(): RoadNetwork {
  // Radius 200 m, 6 radians, about 1 m between samples; no end reached in 30 s.
  return network([
    segment(
      'main',
      Array.from({ length: 1201 }, (_, i): [number, number] => {
        const theta = i / 200;
        return [200 * Math.sin(theta), 200 * (1 - Math.cos(theta))];
      }),
    ),
  ]);
}
function fork(branchAngle: number): RoadNetwork {
  return network(
    [
      segment('main', [
        [0, 0],
        [100, 0],
        [300, 0],
      ]),
      segment('branch', [
        [100, 0],
        [100 + 200 * Math.cos(branchAngle), 200 * Math.sin(branchAngle)],
      ]),
    ],
    [
      {
        id: 'fork',
        attachments: [
          { segmentId: 'main', distM: 100 },
          { segmentId: 'branch', distM: 0 },
        ],
      },
    ],
  );
}
function legacy(overrides: Partial<NetRideState> = {}): NetRideState {
  return {
    segmentId: 'main',
    distM: 200,
    dir: 1,
    lateralM: 0,
    odometerM: 123,
    speedMps: 0,
    leanRad: 0,
    ...overrides,
  };
}
function context(net: RoadNetwork, assist = 0): SteerRideContext {
  return {
    network: net,
    dtS: DT,
    roadHalfWidthM: HALF_WIDTH,
    params,
    assist,
    gradeAt: (road, dist) => routeFrameAt(road.points, dist).grade,
    curvatureAt: (road, dist) => routeFrameAt(road.points, dist).curvaturePerM,
  };
}
function checkPose(state: SteerRideState, net: RoadNetwork): void {
  const road = net.segments.find((s) => s.id === state.segmentId)!;
  const point = sampleRouteAt(road.points, state.distM);
  // Lateral uses ROAD travel direction, not the independently steered bike heading.
  const h = routeHeadingAt(road.points, state.distM) + (state.dir === -1 ? Math.PI : 0);
  expect(
    separation(state, {
      x: point.x + state.lateralM * Math.cos(h),
      y: point.y - state.lateralM * Math.sin(h),
    }),
  ).toBeLessThan(0.05);
  expect(state.headingRad).toBeGreaterThan(-Math.PI);
  expect(state.headingRad).toBeLessThanOrEqual(Math.PI);
  expect(state.distM).toBeGreaterThanOrEqual(0);
  expect(state.distM).toBeLessThanOrEqual(road.lengthM);
}
function curveDrift(assist: number): number {
  const net = arc();
  const ctx = context(net, assist);
  let current = initSteerRide(net, legacy({ distM: 20, speedMps: 12 }));
  let maxLateral = 0;
  let maxOutward = 0;
  for (let i = 0; i < 30 / DT; i++) {
    current = stepSteerRide(current, cruise, ctx).state;
    maxLateral = Math.max(maxLateral, Math.abs(current.lateralM));
    maxOutward = Math.max(maxOutward, current.lateralM);
    expect(Math.abs(current.lateralM)).toBeLessThanOrEqual(HALF_WIDTH + STEER_SHOULDER_M + 1e-9);
  }
  if (assist === 0) {
    // This arc bends left: positive road lateral is the outside of the curve.
    expect(maxOutward).toBeCloseTo(HALF_WIDTH + STEER_SHOULDER_M, 3);
  }
  return maxLateral;
}

// Exactly one numbered acceptance test per specification item.
describe('natural steering acceptance', () => {
  it('1. straight road holds lane and heading and integrates the stepRide distance', () => {
    const net = straight();
    const ctx = context(net, 1);
    const start = initSteerRide(net, legacy({ speedMps: 10 }));
    let current = start;
    let expectedDistance = 0;
    let reference = { ...start, distM: 0 };
    for (let i = 0; i < 10 / DT; i++) {
      reference = {
        ...reference,
        ...stepRide(reference, idle, {
          dtS: DT,
          grade: 0,
          curvaturePerM: 0,
          routeLengthM: 1e9,
          roadHalfWidthM: HALF_WIDTH,
          params,
        }),
      };
      current = stepSteerRide(current, idle, ctx).state;
      expect(current.speedMps).toBeCloseTo(reference.speedMps, 10);
      expectedDistance += reference.speedMps * SPEED_SCALE * DT;
      expect(Math.abs(current.lateralM - start.lateralM)).toBeLessThan(0.05);
      expect(angleError(current.headingRad, Math.PI / 2)).toBeLessThan(DEG);
    }
    expect(expectedDistance).toBeGreaterThan(100);
    expect(Math.abs(current.distM - start.distM - expectedDistance)).toBeLessThan(
      expectedDistance * 0.01,
    );
  });

  it('2. full lane assist follows a radius 200 m arc for 30 seconds', () => {
    expect(curveDrift(1)).toBeLessThan(1);
  });

  it('3. no assist drifts outward to the clamp; partial assist lies between extremes', () => {
    const full = curveDrift(1);
    const partial = curveDrift(0.3);
    const none = curveDrift(0);
    expect(partial).toBeGreaterThan(full);
    expect(partial).toBeLessThan(none);
    expect(none).toBeCloseTo(HALF_WIDTH + STEER_SHOULDER_M, 3);
  });

  it('4. turn radius is positive finite, small at walking speed and strictly increases', () => {
    for (const speed of [0, 0.25, 0.5, 0.75, 1]) {
      const radius = minTurnRadiusM(speed, params);
      expect(Number.isFinite(radius)).toBe(true);
      expect(radius).toBeGreaterThan(0);
      expect(radius).toBeLessThanOrEqual(3);
    }
    fc.assert(
      fc.property(
        fc.double({ min: 0.5, max: params.maxSpeedMps, noNaN: true }),
        fc.double({ min: 0.5, max: params.maxSpeedMps, noNaN: true }),
        (a, b) => {
          // Adjacent IEEE doubles can round to the same radius even for a strict curve.
          fc.pre(Math.abs(a - b) >= 1e-6);
          const ra = minTurnRadiusM(a, params);
          const rb = minTurnRadiusM(b, params);
          expect(Number.isFinite(ra) && Number.isFinite(rb)).toBe(true);
          expect(ra).toBeGreaterThan(0);
          expect(rb).toBeGreaterThan(0);
          if (a < b) expect(ra).toBeLessThan(rb);
          if (b < a) expect(rb).toBeLessThan(ra);
        },
      ),
      { numRuns: 60 },
    );
    expect(minTurnRadiusM(params.maxSpeedMps, params)).toBeGreaterThan(minTurnRadiusM(1, params));
  });

  it('5. a slow left arc U-turn reverses direction and then decreases road distance', () => {
    const net = straight();
    let current = initSteerRide(net, legacy({ lateralM: 2.5, speedMps: 1 }));
    const ctx = context(net);
    let reversed = false;
    let facingBack = false;
    let decreasing = false;
    for (let i = 0; i < 20 / DT; i++) {
      const previous = current;
      current = stepSteerRide(current, { ...cruise, steer: LEFT }, ctx).state;
      expect(Math.abs(current.lateralM)).toBeLessThanOrEqual(HALF_WIDTH + STEER_SHOULDER_M + 1e-9);
      if (current.dir === -1) reversed = true;
      if (
        reversed &&
        current.dir === -1 &&
        angleError(current.headingRad, -Math.PI / 2) < 20 * DEG
      ) {
        facingBack = true;
        if (current.distM < previous.distM) decreasing = true;
      }
    }
    expect(reversed).toBe(true);
    expect(facingBack).toBe(true);
    expect(decreasing).toBe(true);
  });

  it('6. standstill pivot rotates without travel and crosses 90 degrees once with hysteresis', () => {
    const net = straight();
    const ctx = context(net);
    const start = initSteerRide(net, legacy());
    let current = start;
    for (let i = 0; i < 3 / DT; i++) {
      current = stepSteerRide(current, { ...idle, steer: LEFT }, ctx).state;
      expect(current.speedMps).toBe(0);
      expect(separation(current, start)).toBeLessThan(0.5);
    }
    expect(angleError(current.headingRad, start.headingRad)).toBeGreaterThan(20 * DEG);
    // Start just before 90 degrees: avoid imposing an unspecified pivot angular speed.
    current = { ...start, headingRad: 0.1 * DEG };
    let flips = 0;
    for (let i = 0; i < 3 / DT && current.dir === 1; i++) {
      const next = stepSteerRide(current, { ...idle, steer: LEFT }, ctx).state;
      if (next.dir !== current.dir) flips++;
      current = next;
      checkPose(current, net);
    }
    expect(current.dir).toBe(-1);
    expect(angleError(current.headingRad, Math.PI / 2)).toBeGreaterThan(Math.PI / 2);
    // Sensor-sized oscillations around the threshold must not undo the completed flip.
    for (let i = 0; i < 20; i++) {
      const previousDir = current.dir;
      current = stepSteerRide({ ...current, headingRad: (i % 2 ? 1 : -1) * 1e-6 }, idle, ctx).state;
      if (current.dir !== previousDir) flips++;
      expect(current.dir).toBe(-1);
    }
    expect(flips).toBe(1);
  });

  it('7. random low-speed steering preserves continuity, path odometer and road projection', () => {
    const net = straight();
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 5, noNaN: true }),
        fc.array(fc.double({ min: -1, max: 1, noNaN: true }), { minLength: 120, maxLength: 240 }),
        (speedMps, steers) => {
          let current = initSteerRide(net, legacy({ speedMps, lateralM: 2.5 }));
          current = { ...current, headingRad: 0.1 * DEG };
          let travelled = 0;
          const initialOdometer = current.odometerM;
          for (const steer of steers) {
            const previous = current;
            current = stepSteerRide(current, { ...cruise, steer }, context(net)).state;
            const distance = separation(current, previous);
            expect(distance).toBeLessThanOrEqual(
              Math.max(previous.speedMps, current.speedMps) * SPEED_SCALE * DT + 0.05,
            );
            expect(current.odometerM).toBeGreaterThanOrEqual(previous.odometerM);
            // At 60 Hz the short arc/chord difference is below 1 mm at these speeds.
            expect(Math.abs(current.odometerM - previous.odometerM - distance)).toBeLessThan(0.001);
            travelled += distance;
            checkPose(current, net);
          }
          expect(Math.abs(current.odometerM - initialOdometer - travelled)).toBeLessThan(0.05);
        },
      ),
      { numRuns: 40 },
    );
  });

  it('8. T junction goes straight without steer and selects north by world heading without a snap', () => {
    const net = fork(90 * DEG);
    const ctx = context(net);
    const start = initSteerRide(net, legacy({ distM: 99.99, speedMps: 5 }));
    const straightResult = stepSteerRide(start, cruise, ctx);
    expect(straightResult.state.segmentId).toBe('main');
    expect(straightResult.state.distM).toBeGreaterThan(100);
    expect(straightResult.crossedJunctionIds).toEqual(['fork']);
    const aimed = { ...start, headingRad: Math.PI / 2 - 60 * DEG };
    expect(angleError(aimed.headingRad, Math.PI / 2)).toBeGreaterThanOrEqual(50 * DEG);
    const turnInput = { ...cruise, steer: LEFT };
    const turned = stepSteerRide(aimed, turnInput, ctx);
    // An identical step on the same geometry without a junction isolates any switch-induced snap.
    const controlNet = network([net.segments[0]!]);
    const control = stepSteerRide(aimed, turnInput, context(controlNet));
    expect(turned.state.segmentId).toBe('branch');
    expect(turned.state.dir).toBe(1);
    expect(turned.crossedJunctionIds).toEqual(['fork']);
    expect(separation(turned.state, aimed)).toBeLessThan(0.5);
    expect(angleError(turned.state.headingRad, control.state.headingRad)).toBeLessThan(1e-8);
    checkPose(turned.state, net);
  });

  it('9. Y junction chooses the closest exit: 20 degrees takes a 30-degree branch; 5 stays straight', () => {
    const net = fork(30 * DEG);
    for (const [angle, expectedSegment] of [
      [20, 'branch'],
      [5, 'main'],
    ] as const) {
      const start = initSteerRide(net, legacy({ distM: 99.99, speedMps: 5 }));
      const aimed = { ...start, headingRad: Math.PI / 2 - angle * DEG };
      const result = stepSteerRide(aimed, cruise, context(net));
      expect(result.state.segmentId).toBe(expectedSegment);
      expect(result.state.dir).toBe(1);
      expect(result.crossedJunctionIds).toEqual(['fork']);
      expect(separation(result.state, aimed)).toBeLessThan(0.5);
      checkPose(result.state, net);
    }
  });

  it('10. a dead end stops the bike; standstill pivot permits riding away', () => {
    const net = straight();
    const ctx = context(net);
    const start = initSteerRide(net, legacy({ distM: 1999.99, speedMps: 5 }));
    const stopped = stepSteerRide(start, cruise, ctx);
    expect(stopped.blocked).toBe(true);
    expect(stopped.state.speedMps).toBe(0);
    expect(stopped.state.distM).toBe(2000);
    let current = stopped.state;
    for (let i = 0; i < 20 / DT; i++) {
      if (current.dir === -1 && angleError(current.headingRad, -Math.PI / 2) < 20 * DEG) break;
      current = stepSteerRide(current, { ...idle, steer: LEFT }, ctx).state;
      expect(current.speedMps).toBe(0);
    }
    expect(current.dir).toBe(-1);
    expect(angleError(current.headingRad, -Math.PI / 2)).toBeLessThan(20 * DEG);
    const away = stepSteerRide(current, { ...idle, throttle: 1 }, ctx);
    expect(away.blocked).toBe(false);
    expect(away.state.speedMps).toBeGreaterThan(0);
    expect(away.state.distM).toBeLessThan(current.distM);
  });

  it('11. clamp contact at 30 degrees removes at least 10 percent speed and aligns the heading', () => {
    const net = straight();
    const start = initSteerRide(
      net,
      legacy({
        speedMps: 8,
        lateralM: HALF_WIDTH + STEER_SHOULDER_M - 0.01,
      }),
    );
    const aimed = { ...start, headingRad: Math.PI / 2 + 30 * DEG };
    const result = stepSteerRide(aimed, cruise, context(net));
    expect(Math.abs(result.state.lateralM)).toBeLessThanOrEqual(
      HALF_WIDTH + STEER_SHOULDER_M + 1e-9,
    );
    expect(result.state.speedMps).toBeLessThanOrEqual(8 * 0.9);
    expect(angleError(result.state.headingRad, Math.PI / 2)).toBeLessThan(30 * DEG);
  });

  it('12. identical initial state and input sequence produce deeply equal state sequences', () => {
    const net = fork(30 * DEG);
    const inputs = Array.from({ length: 240 }, (_, i): RideInput => ({
      throttle: i < 120 ? 0.4 : 0,
      brake: i > 180 ? 0.2 : 0,
      steer: Math.sin(i / 12),
    }));
    const run = (): ReturnType<typeof stepSteerRide>[] => {
      let current = initSteerRide(net, legacy({ distM: 90, speedMps: 2 }));
      return inputs.map((input) => {
        const result = stepSteerRide(current, input, context(net, 0.3));
        current = result.state;
        return {
          ...result,
          state: { ...result.state },
          crossedJunctionIds: [...result.crossedJunctionIds],
        };
      });
    };
    const first = run();
    expect(first).toHaveLength(240);
    expect(run()).toEqual(first);
  });

  it('13. NaN controls/pose and assist outside 0..1 throw RangeError', () => {
    const net = straight();
    // Construct a valid eastbound pose directly so each assertion exercises step validation.
    const valid: SteerRideState = { ...legacy(), x: 200, y: 0, headingRad: Math.PI / 2 };
    for (const field of ['steer', 'throttle'] as const) {
      expect(() => stepSteerRide(valid, { ...idle, [field]: NaN }, context(net))).toThrow(
        RangeError,
      );
    }
    for (const assist of [-0.01, 1.01, NaN]) {
      expect(() => stepSteerRide(valid, idle, context(net, assist))).toThrow(RangeError);
    }
    for (const field of ['x', 'y', 'headingRad'] as const) {
      expect(() => stepSteerRide({ ...valid, [field]: NaN }, idle, context(net))).toThrow(
        RangeError,
      );
    }
  });

  it('14. legacy reverse pose is right of travel and an idle standstill step changes nothing', () => {
    const net = straight();
    const old = legacy({ dir: -1, lateralM: 1.2 });
    const state = initSteerRide(net, old);
    const road = net.segments[0]!;
    const point = sampleRouteAt(road.points, old.distM);
    const directed = directedSampleAt(road.points, old.distM, -1);
    expect(state).toMatchObject(old);
    expect(state.x).toBeCloseTo(point.x, 10);
    expect(state.y).toBeCloseTo(point.y + 1.2, 10); // Westbound right is north.
    expect(
      angleError(state.headingRad, wrap(routeHeadingAt(road.points, old.distM) + Math.PI)),
    ).toBeLessThan(1e-10);
    expect(angleError(state.headingRad, directed.headingRad)).toBeLessThan(1e-10);
    checkPose(state, net);
    const result = stepSteerRide(state, idle, context(net));
    expect(result.state).toEqual(state);
    expect(result.blocked).toBe(false);
    expect(result.crossedJunctionIds).toEqual([]);
  });
});
