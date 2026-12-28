import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

// Through the index: ground-sampler.ts and index.ts import each other, so entering there breaks.
import { RIDE_ROAD_HALF_WIDTH_M, standUpSpot } from '../index.ts';
import { hairpin, straight } from '../life/fixtures.ts';
import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import { routeFrameAt } from '../world/route-frame.ts';
import { routeHeadingAt } from '../world/route-heading.ts';
import { sampleRouteAt } from '../world/route-sampling.ts';
import type { MotorbikeParams, RideInput } from './motorbike.ts';
import { RIDE_LANE_M, startRide } from './start.ts';
import { stepSteerRide, type SteerRideContext, type SteerRideState } from './steer-ride.ts';

const DT = 1 / 60;
const BIKE_HALF_WIDTH_M = 0.5;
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
const DIRS: readonly (1 | -1)[] = [1, -1];
const RIDES = DIRS.flatMap((dir) => [0, 1].map((assist) => ({ dir, assist })));

function onlyRoad(network: RoadNetwork): NetworkSegment {
  const road = network.segments[0];
  if (!road) throw new Error('Missing road fixture');
  return road;
}
function context(assist: number): SteerRideContext {
  return {
    network: straight,
    dtS: DT,
    roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
    params,
    assist,
    gradeAt: (road, dist) => routeFrameAt(road.points, dist).grade,
    curvatureAt: (road, dist) => routeFrameAt(road.points, dist).curvaturePerM,
  };
}
function run(start: SteerRideState, input: RideInput, assist: number, seconds: number) {
  const ctx = context(assist);
  let current = start;
  return Array.from({ length: Math.round(seconds / DT) }, () => {
    current = stepSteerRide(current, input, ctx).state;
    return current;
  });
}

describe('startRide', () => {
  // Literal numbers, so a wrong constant cannot agree with itself.
  it.each([
    { dir: 1, x: 1.6, headingRad: 0, side: 'east' },
    { dir: -1, x: -1.6, headingRad: Math.PI, side: 'west' },
  ] as const)('1. stands $side of the centre line for dir $dir', ({ dir, x, headingRad }) => {
    expect(RIDE_LANE_M).toBe(1.6);
    const state = startRide(straight, { segmentId: 'thang', distM: 500, dir });
    expect(state.x).toBeCloseTo(x, 9);
    expect(state.y).toBeCloseTo(500, 9);
    expect(state.headingRad).toBeCloseTo(headingRad, 9);
    expect(state).toMatchObject({
      segmentId: 'thang',
      distM: 500,
      dir,
      // Right of travel is positive both ways, so the sign must not follow dir.
      lateralM: 1.6,
      holdLateralM: 1.6,
      odometerM: 500,
      speedMps: 0,
      leanRad: 0,
    });
  });

  it.each([
    [-5, 0],
    [0, 0],
    [1234.5, 1234.5],
    [3000, 3000],
    [3005, 3000],
    [NaN, 0],
    // Not a place on the road, so it must not turn into the far end.
    [Infinity, 0],
    [-Infinity, 0],
  ])('2. distance %s m starts at %s m, and so does the odometer', (distM, expected) => {
    for (const dir of DIRS) {
      const state = startRide(straight, { segmentId: 'thang', distM, dir });
      expect(state.distM).toBeCloseTo(expected, 9);
      expect(state.odometerM).toBeCloseTo(expected, 9);
      expect(state.x).toBeCloseTo(1.6 * dir, 9);
      expect(state.y).toBeCloseTo(expected, 9);
    }
  });

  it('3. rides towards the end of the road when no direction is given', () => {
    const state = startRide(straight, { segmentId: 'thang', distM: 500 });
    expect(state.dir).toBe(1);
    expect(state).toEqual(startRide(straight, { segmentId: 'thang', distM: 500, dir: 1 }));
  });

  it('4. an unknown segment throws RangeError', () => {
    expect(() => startRide(straight, { segmentId: 'mat', distM: 500 })).toThrow(RangeError);
    expect(() => startRide(straight, { segmentId: 'mat', distM: NaN, dir: -1 })).toThrow(
      RangeError,
    );
  });

  it.each(DIRS)('5. the whole bike is inside its own half for dir %s', (dir) => {
    // The centre line is x = 0, so the world position gives the offset without lateralM.
    const rightM = startRide(straight, { segmentId: 'thang', distM: 500, dir }).x * dir;
    expect(rightM - BIKE_HALF_WIDTH_M).toBeGreaterThan(0);
    expect(rightM + BIKE_HALF_WIDTH_M).toBeLessThan(RIDE_ROAD_HALF_WIDTH_M);
  });

  it.each(RIDES)('6a. waiting 5 s does not move it: dir $dir, assist $assist', (ride) => {
    const start = startRide(straight, { segmentId: 'thang', distM: 1500, dir: ride.dir });
    for (const state of run(start, idle, ride.assist, 5)) {
      expect(state.lateralM).toBeCloseTo(1.6, 9);
      expect(state.x).toBeCloseTo(1.6 * ride.dir, 9);
      expect(state.y).toBeCloseTo(1500, 9);
    }
  });

  it.each(RIDES)('6b. riding on for 10 s keeps the lane: dir $dir, assist $assist', (ride) => {
    const start = startRide(straight, { segmentId: 'thang', distM: 1500, dir: ride.dir });
    const states = run(start, full, ride.assist, 10);
    for (const state of states) {
      expect(Math.abs(state.lateralM - 1.6)).toBeLessThanOrEqual(0.1);
      expect(Math.abs(state.x - 1.6 * ride.dir)).toBeLessThanOrEqual(0.1);
    }
    const final = states.at(-1);
    if (!final) throw new Error('Missing ride results');
    // A bike that never gets going would keep its lane too.
    expect((final.y - 1500) * ride.dir).toBeGreaterThan(100);
    expect(final.dir).toBe(ride.dir);
  });

  it('7. is in the right lane anywhere on a bent road', () => {
    const road = onlyRoad(hairpin);
    const anywhere = fc.double({ min: -50, max: road.lengthM + 50, noNaN: true });
    // Random metres rarely hit the short bend between the two long legs.
    const inBend = fc.double({ min: 590, max: 635, noNaN: true });
    fc.assert(
      fc.property(fc.oneof(anywhere, inBend), fc.constantFrom(...DIRS), (distM, dir) => {
        const state = startRide(hairpin, { segmentId: road.id, distM, dir });
        const onRoadM = Math.min(road.lengthM, Math.max(0, distM));
        const centre = sampleRouteAt(road.points, onRoadM);
        const travelRad = routeHeadingAt(road.points, onRoadM) + (dir === -1 ? Math.PI : 0);
        const dx = state.x - centre.x;
        const dy = state.y - centre.y;
        expect(dx * Math.cos(travelRad) - dy * Math.sin(travelRad)).toBeCloseTo(RIDE_LANE_M, 6);
        expect(dx * Math.sin(travelRad) + dy * Math.cos(travelRad)).toBeCloseTo(0, 6);
        expect(Math.cos(state.headingRad - travelRad)).toBeCloseTo(1, 9);
      }),
    );
  });

  it.each(DIRS)('8. is the lane a fallen rider stands up in, for dir %s', (dir) => {
    const at = { segmentId: 'thang', distM: 500, dir };
    expect(startRide(straight, at).lateralM).toBe(standUpSpot(straight, at, [], []).lateralM);
  });
});
