import { describe, expect, it } from 'vitest';

import { parseRoadNetwork, type NetworkSegment, type RoadNetwork } from '../network/schema.ts';
import { routeFrameAt } from '../world/route-frame.ts';
import { type MotorbikeParams, type RideInput } from './motorbike.ts';
import type { NetRideState } from './network-ride.ts';
import {
  ASSIST_RECOVER_M,
  initSteerRide,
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

function straight(): RoadNetwork {
  return parseRoadNetwork({
    schemaVersion: 1,
    id: 'steer-network',
    name: 'Synthetic steering network',
    attribution: ['Synthetic test data'],
    generatedAt: '2026-01-01T00:00:00Z',
    origin: { lat: 0, lon: 0 },
    segments: [
      segment('main', [
        [0, 0],
        [2000, 0],
      ]),
    ],
    junctions: [],
  });
}

function legacy(overrides: Partial<NetRideState> = {}): NetRideState {
  return {
    segmentId: 'main',
    distM: 200,
    dir: 1,
    lateralM: 0,
    odometerM: 0,
    speedMps: 0,
    leanRad: 0,
    ...overrides,
  };
}

function context(net: RoadNetwork): SteerRideContext {
  return {
    network: net,
    dtS: DT,
    roadHalfWidthM: HALF_WIDTH,
    params,
    assist: 1,
    offRoad: { groundElevM: () => 100 },
    gradeAt: (road, dist) => routeFrameAt(road.points, dist).grade,
    curvatureAt: (road, dist) => routeFrameAt(road.points, dist).curvaturePerM,
  };
}

function run(
  start: SteerRideState,
  input: RideInput,
  seconds: number,
  ctx: SteerRideContext,
): ReturnType<typeof stepSteerRide>[] {
  let current = start;
  const results: ReturnType<typeof stepSteerRide>[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const result = stepSteerRide(current, input, ctx);
    results.push(result);
    current = result.state;
  }
  return results;
}

describe('lane recovery acceptance', () => {
  it('R1. gently returns from the recovery band to the held lane', () => {
    const net = straight();
    const start = initSteerRide(net, legacy({ lateralM: 5.5, speedMps: 10 }));
    const results = run({ ...start, holdLateralM: 0 }, idle, 5, context(net));

    for (const { state } of results) expect(state.holdLateralM).toBe(0);
    const final = results.at(-1)?.state;
    if (!final) throw new Error('Missing recovery results');
    expect(Math.abs(final.lateralM)).toBeLessThanOrEqual(0.3);
  });

  it('R2. outside the recovery band, heading stays unchanged and hold follows lateral', () => {
    const net = straight();
    const start = initSteerRide(net, legacy({ lateralM: 7, speedMps: 5 }));
    const results = run(
      { ...start, headingRad: start.headingRad + 10 * DEG, holdLateralM: 0 },
      idle,
      1,
      context(net),
    );
    const heading = start.headingRad + 10 * DEG;

    for (const { state } of results) {
      expect(state.headingRad).toBeCloseTo(heading, 9);
      expect(state.holdLateralM).toBe(state.lateralM);
    }
  });

  it('R3. steering into the recovery band establishes a lane that idle assist holds', () => {
    const net = straight();
    const ctx = context(net);
    let current = initSteerRide(net, legacy({ speedMps: 10 }));
    let steeringSteps = 0;
    while (current.lateralM <= 5 && steeringSteps < 600) {
      current = stepSteerRide(current, { ...idle, steer: 1 }, ctx).state;
      steeringSteps++;
    }
    expect(current.lateralM).toBeGreaterThan(5);

    const results = run(current, idle, 3, ctx);
    const firstIdle = results[0]?.state;
    const final = results.at(-1)?.state;
    if (!firstIdle || !final) throw new Error('Missing idle results');
    // Releasing steer keeps the lane reached by the last steering step.
    const heldLateral = current.lateralM;
    expect(firstIdle.holdLateralM).toBe(heldLateral);
    expect(Math.abs(final.lateralM - heldLateral)).toBeLessThanOrEqual(0.3);
  });

  it('R4. exports the two metre recovery band', () => {
    expect(ASSIST_RECOVER_M).toBe(2);
  });
});
