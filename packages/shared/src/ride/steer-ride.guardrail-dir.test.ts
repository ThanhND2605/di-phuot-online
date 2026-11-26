import { describe, expect, it } from 'vitest';
import { parseRoadNetwork, type RoadNetwork } from '../network/schema.ts';
import { routeHeadingAt } from '../world/route-heading.ts';
import { routeFrameAt } from '../world/route-frame.ts';
import type { MotorbikeParams, RideInput } from './motorbike.ts';
import {
  STEER_SHOULDER_M,
  initSteerRide,
  stepSteerRide,
  type SteerRideContext,
  type SteerRideState,
} from './steer-ride.ts';

const DT = 1 / 60;
const HALF_WIDTH = 2.9;
const LIMIT = HALF_WIDTH + STEER_SHOULDER_M;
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
type Step = ReturnType<typeof stepSteerRide>;

function straight(): RoadNetwork {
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
function context(net: RoadNetwork, withOffRoad = true): SteerRideContext {
  return {
    network: net,
    dtS: DT,
    roadHalfWidthM: HALF_WIDTH,
    params,
    assist: 0,
    gradeAt: (road, dist) => routeFrameAt(road.points, dist).grade,
    curvatureAt: (road, dist) => routeFrameAt(road.points, dist).curvaturePerM,
    guardRail: (seg, d, side) => seg === 'main' && side === -1 && d >= 400 && d <= 600,
    ...(withOffRoad ? { offRoad: { groundElevM: () => 100 } } : {}),
  };
}
function start(net: RoadNetwork, dir: 1 | -1, distM: number, headingRad: number): SteerRideState {
  return {
    ...initSteerRide(net, {
      segmentId: 'main',
      distM,
      dir,
      lateralM: 0,
      odometerM: 123,
      speedMps: 10,
      leanRad: 0,
    }),
    headingRad,
  };
}
function run(initial: SteerRideState, ctx: SteerRideContext): Step[] {
  let current = { ...initial };
  return Array.from({ length: 120 }, () => {
    const result = stepSteerRide(current, idle, ctx);
    current = result.state;
    return result;
  });
}
function angleError(heading: number, target: number): number {
  return Math.abs(Math.atan2(Math.sin(heading - target), Math.cos(heading - target)));
}
function curve(): RoadNetwork {
  const net = straight();
  const segment = net.segments[0];
  if (!segment) throw new Error('Expected main segment');
  // Arc stations every 2 m, plus the exact quarter-circle endpoint.
  const lengthM = (200 * Math.PI) / 2;
  const points = Array.from({ length: Math.ceil(lengthM / 2) + 1 }, (_, i) => {
    const distM = Math.min(i * 2, lengthM);
    const angle = distM / 200;
    const x = 200 * Math.cos(angle);
    const y = 200 * Math.sin(angle);
    return { x, y, lat: y / 111_320, lon: x / 111_320, elevM: 100, distM };
  });
  return parseRoadNetwork({ ...net, segments: [{ ...segment, lengthM, points }] });
}

describe('T22E-4 E2-A guard wall direction regressions', () => {
  it('7. reverse north-west approach impacts once at normal speed and stops', () => {
    const net = straight();
    const results = run(start(net, -1, 500, -Math.PI / 4), context(net));
    const hits = results.filter((result) => result.impact !== null);
    expect(hits).toHaveLength(1);
    const hit = hits[0];
    if (!hit || !hit.impact) throw new Error('Expected reverse wall impact');
    expect(hit.impact.kind).toBe('wall');
    expect(Math.abs(hit.impact.speedMps - 10 * Math.sin(45 * DEG))).toBeLessThanOrEqual(0.5);
    for (const result of results) expect(result.state.y).toBeLessThanOrEqual(4.45);
    for (const result of results.slice(results.indexOf(hit))) expect(result.state.speedMps).toBe(0);
  });

  it('8. reverse shallow north approach scrapes and stays westbound', () => {
    const net = straight();
    const results = run(start(net, -1, 500, -Math.PI / 2 + 10 * DEG), context(net));
    for (const result of results) {
      expect(result.impact).toBeNull();
      expect(result.state.y).toBeLessThanOrEqual(4.45);
    }
    const last = results[results.length - 1];
    if (!last) throw new Error('Expected reverse scrape result');
    expect(last.state.y).toBeGreaterThanOrEqual(LIMIT - 0.05);
    expect(angleError(last.state.headingRad, -Math.PI / 2)).toBeLessThanOrEqual(2 * DEG);
    expect(last.state.speedMps).toBeGreaterThan(0);
    expect(last.state.speedMps).toBeLessThan(10);
  });

  it('9. quarter-circle outside approach impacts once and stays inside the wall radius', () => {
    const net = curve();
    const segment = net.segments[0];
    if (!segment) throw new Error('Expected curve segment');
    const heading = routeHeadingAt(segment.points, 150);
    expect(heading).toBeCloseTo(-150 / 200, 5);
    const ctx: SteerRideContext = {
      ...context(net),
      guardRail: (id, _dist, side) => id === 'main' && side === 1,
    };
    const results = run(start(net, 1, 150, heading + Math.PI / 6), ctx);
    const hits = results.filter((result) => result.impact !== null);
    expect(hits).toHaveLength(1);
    const hit = hits[0];
    if (!hit || !hit.impact) throw new Error('Expected outside curve wall impact');
    expect(hit.impact.kind).toBe('wall');
    expect(Math.abs(hit.impact.speedMps - 10 * Math.sin(30 * DEG))).toBeLessThanOrEqual(0.6);
    for (const result of results) {
      expect(Math.hypot(result.state.x, result.state.y)).toBeLessThanOrEqual(200 + 4.4 + 0.05);
    }
  });
});
