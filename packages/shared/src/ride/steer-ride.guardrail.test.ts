import { describe, expect, it } from 'vitest';
import { parseRoadNetwork, type RoadNetwork } from '../network/schema.ts';
import { routeFrameAt } from '../world/route-frame.ts';
import type { MotorbikeParams, RideInput } from './motorbike.ts';
import {
  CRASH_MIN_SPEED_MPS,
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
function start(net: RoadNetwork, distM = 500, headingRad = Math.PI / 4): SteerRideState {
  return {
    ...initSteerRide(net, {
      segmentId: 'main',
      distM,
      dir: 1,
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
function angleError(heading: number): number {
  return Math.abs(Math.atan2(Math.sin(heading - Math.PI / 2), Math.cos(heading - Math.PI / 2)));
}

describe('T22E-4 E1 guard wall collision acceptance', () => {
  it('8. a 45 degree north approach impacts exactly once at normal speed and stops', () => {
    const net = straight();
    const results = run(start(net), context(net));
    const hits = results.filter((result) => result.impact !== null);
    expect(hits).toHaveLength(1);
    const hit = hits[0];
    if (!hit || !hit.impact) throw new Error('Expected guard wall impact');
    expect(hit.impact.kind).toBe('wall');
    expect(Math.abs(hit.impact.speedMps - 10 * Math.sin(45 * DEG))).toBeLessThanOrEqual(0.5);
    expect(hit.state.speedMps).toBe(0);
    const hitIndex = results.indexOf(hit);
    for (const result of results) expect(result.state.y).toBeLessThanOrEqual(LIMIT + 0.05);
    for (const result of results.slice(hitIndex)) expect(result.state.speedMps).toBe(0);
  });

  it('9. a 10 degree north approach scrapes parallel with positive reduced speed', () => {
    expect(CRASH_MIN_SPEED_MPS).toBe(8 / 3.6);
    expect(10 * Math.sin(10 * DEG)).toBeLessThan(CRASH_MIN_SPEED_MPS);
    const net = straight();
    const results = run(start(net, 500, Math.PI / 2 - 10 * DEG), context(net));
    for (const result of results) {
      expect(result.impact).toBeNull();
      expect(result.state.y).toBeLessThanOrEqual(LIMIT + 0.05);
    }
    const contactIndex = results.findIndex(
      (result) => result.state.y >= LIMIT - 0.05 && angleError(result.state.headingRad) <= 2 * DEG,
    );
    const contact = results[contactIndex];
    const previous = results[contactIndex - 1];
    if (!contact || !previous) throw new Error('Expected scrape after approaching the wall');
    // One idle frame adds passive drag to the specified cos² contact loss.
    expect(
      Math.abs(contact.state.speedMps - previous.state.speedMps * Math.cos(10 * DEG) ** 2),
    ).toBeLessThanOrEqual(0.02);
    for (const result of results.slice(contactIndex)) {
      expect(angleError(result.state.headingRad)).toBeLessThanOrEqual(2 * DEG);
      expect(result.state.speedMps).toBeGreaterThan(0);
      expect(result.state.speedMps).toBeLessThan(10);
    }
  });

  it('10. outside the guarded range the bike goes off-road north within two seconds', () => {
    const net = straight();
    const results = run(start(net, 800), context(net));
    for (const result of results) expect(result.impact).toBeNull();
    expect(results.some((result) => result.surface === 'offroad' && result.state.y > LIMIT)).toBe(
      true,
    );
  });

  it('11. south is side +1 and has no wall at the north guarded chainage', () => {
    const net = straight();
    const results = run(start(net, 500, (3 * Math.PI) / 4), context(net));
    for (const result of results) expect(result.impact).toBeNull();
    expect(results.some((result) => result.surface === 'offroad' && result.state.y < -LIMIT)).toBe(
      true,
    );
  });

  it('12. without offRoad the guard hook preserves the E1 clamp without impact', () => {
    const net = straight();
    const initial = start(net);
    const ctx = context(net, false);
    const results = run(initial, ctx);
    for (const result of results) {
      expect(result.impact).toBeNull();
      expect(Math.abs(result.state.lateralM)).toBeLessThanOrEqual(LIMIT);
    }
    expect(results.some((result) => Math.abs(result.state.lateralM) >= LIMIT - 1e-9)).toBe(true);
    const withoutHook = { ...ctx };
    delete withoutHook.guardRail;
    expect(results).toEqual(run(initial, withoutHook));
  });

  it('13. identical inputs yield deep-equal complete result sequences', () => {
    const net = straight();
    const ctx = context(net);
    for (const heading of [Math.PI / 4, Math.PI / 2 - 10 * DEG]) {
      const initial = start(net, 500, heading);
      const first = run(initial, ctx);
      expect(first).toHaveLength(120);
      expect(run(initial, ctx)).toEqual(first);
    }
  });
});
