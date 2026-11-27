import { describe, expect, it } from 'vitest';

import { parseRoadNetwork, type NetworkSegment, type RoadNetwork } from '../network/schema.ts';
import { routeFrameAt } from '../world/route-frame.ts';
import { routeHeadingAt } from '../world/route-heading.ts';
import { type MotorbikeParams, type RideInput } from './motorbike.ts';
import type { NetRideState } from './network-ride.ts';
import {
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

function context(net: RoadNetwork, assist = 1): SteerRideContext {
  return {
    network: net,
    dtS: DT,
    roadHalfWidthM: HALF_WIDTH,
    params,
    assist,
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
  it('R1. gently returns from lateral +5.5 m to held lane 0', () => {
    const net = straight();
    const start = initSteerRide(net, legacy({ lateralM: 5.5, speedMps: 10 }));
    const results = run({ ...start, holdLateralM: 0 }, idle, 5, context(net));

    for (const { state } of results) expect(state.holdLateralM).toBe(0);
    const final = results.at(-1)?.state;
    if (!final) throw new Error('Missing recovery results');
    expect(Math.abs(final.lateralM)).toBeLessThanOrEqual(0.3);
  });

  it('R2. returns from lateral −18.5 m to held lane 0', () => {
    const net = straight();
    const start = initSteerRide(net, legacy({ lateralM: -18.5, speedMps: 6 }));
    const results = run({ ...start, holdLateralM: 0 }, idle, 10, context(net));

    for (const { state } of results) expect(state.holdLateralM).toBe(0);
    const final = results.at(-1)?.state;
    if (!final) throw new Error('Missing off-road recovery results');
    expect(Math.abs(final.lateralM)).toBeLessThanOrEqual(0.5);
  });

  it('R3. a small steering input chooses a lane that idle assist holds', () => {
    const net = straight();
    const ctx = context(net);
    const start = initSteerRide(net, legacy({ lateralM: 5, speedMps: 10 }));
    const steeringResult = stepSteerRide(start, { ...idle, steer: 0.01 }, ctx);
    const hold = steeringResult.state.lateralM;
    const results = run(steeringResult.state, idle, 3, ctx);

    for (const { state } of results) expect(state.holdLateralM).toBe(hold);
    const final = results.at(-1)?.state;
    if (!final) throw new Error('Missing idle results');
    expect(Math.abs(final.lateralM - hold)).toBeLessThanOrEqual(0.3);
  });

  it('R4. zero assist preserves heading off-road', () => {
    const net = straight();
    const road = net.segments[0];
    if (!road) throw new Error('Missing straight road fixture');
    const start = initSteerRide(net, legacy({ lateralM: 10, speedMps: 5 }));
    const heading = routeHeadingAt(road.points, start.distM) + 30 * DEG;
    const results = run({ ...start, headingRad: heading }, idle, 1, context(net, 0));

    for (const { state } of results) expect(state.headingRad).toBeCloseTo(heading, 9);
  });
});
