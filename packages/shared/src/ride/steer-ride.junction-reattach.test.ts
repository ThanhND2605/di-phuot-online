import { describe, expect, it } from 'vitest';

import { parseRoadNetwork, type NetworkSegment, type RoadNetwork } from '../network/schema.ts';
import type { MotorbikeParams } from './motorbike.ts';
import {
  initSteerRide,
  stepSteerRide,
  type SteerRideContext,
  type SteerRideState,
} from './steer-ride.ts';

const DT = 0.05;
const SHARP_TURN = Math.PI / 2 + 0.17;
const fullThrottle = { throttle: 1, brake: 0, steer: 0 };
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

function straightSegment(
  id: string,
  x: number,
  y: number,
  dx: number,
  dy: number,
  lengthM: number,
): NetworkSegment {
  return {
    id,
    name: id,
    lengthM,
    stops: [],
    points: Array.from({ length: lengthM / 10 + 1 }, (_, i) => ({
      x: x + dx * i * 10,
      y: y + dy * i * 10,
      lat: (y + dy * i * 10) / 111_320,
      lon: (x + dx * i * 10) / 111_320,
      elevM: 100,
      distM: i * 10,
    })),
  };
}

function tJunction(connected = true): RoadNetwork {
  // Schema IDs are lowercase slugs: a = A (+x), b = B (+y, heading zero).
  return parseRoadNetwork({
    schemaVersion: 1,
    id: 't-junction',
    name: 'Synthetic T junction',
    attribution: ['Synthetic test data'],
    generatedAt: '2026-01-01T00:00:00Z',
    origin: { lat: 0, lon: 0 },
    segments: [straightSegment('a', -500, 0, 1, 0, 1000), straightSegment('b', 0, -300, 0, 1, 300)],
    junctions: connected
      ? [
          {
            id: 'j',
            attachments: [
              { segmentId: 'a', distM: 500 },
              { segmentId: 'b', distM: 300 },
            ],
          },
        ]
      : [],
  });
}

function context(network: RoadNetwork): SteerRideContext {
  return {
    network,
    dtS: DT,
    roadHalfWidthM: 2.9,
    params,
    assist: 0,
    gradeAt: () => 0,
    curvatureAt: () => 0,
    offRoad: { groundElevM: () => 100 },
  };
}

function start(
  network: RoadNetwork,
  segmentId = 'b',
  distM = 299.5,
  headingRad = -SHARP_TURN,
  speedMps = 3,
): SteerRideState {
  return {
    ...initSteerRide(network, {
      segmentId,
      distM,
      dir: 1,
      speedMps,
      lateralM: 0,
      leanRad: 0,
      odometerM: 0,
    }),
    headingRad,
  };
}

function pivotLeft(
  state: SteerRideState,
  ctx: SteerRideContext,
): { state: SteerRideState; steps: number } {
  let current = state;
  let steps = 0;
  // Pivot through the real input path; shorten the final input to avoid overshoot.
  for (; steps < 200 && current.headingRad > -SHARP_TURN; steps++) {
    const steer = -Math.min(1, (current.headingRad + SHARP_TURN) / (0.8 * DT));
    current = stepSteerRide(current, { throttle: 0, brake: 1, steer }, ctx).state;
    expect(current.speedMps).toBe(0);
    expect(current.x).toBeCloseTo(state.x, 10);
    expect(current.y).toBeCloseTo(state.y, 10);
  }
  expect(current.headingRad).toBeCloseTo(-SHARP_TURN, 10);
  expect(current.segmentId).toBe('b');
  return { state: current, steps };
}

function expectSharpExit(
  state: SteerRideState,
  ctx: SteerRideContext,
  dir: 1 | -1,
  maxSteps = 200,
): void {
  let current = state;
  let transferred = false;
  for (let i = 0; i < maxSteps; i++) {
    const result = stepSteerRide(current, fullThrottle, ctx);
    current = result.state;
    if (current.segmentId === 'a') transferred = true;
    if (transferred) {
      expect(current.segmentId).toBe('a');
      expect(current.dir).toBe(dir);
      expect(result.surface).not.toBe('offroad');
      // End the manoeuvre after travelling 20 m along A. With zero steer and
      // assist, continuing indefinitely would deliberately drive off A too.
      if ((current.distM - 500) * dir > 20) break;
    }
  }
  expect(current.segmentId, 'sharp turn must attach to the connected main road').toBe('a');
  expect(transferred).toBe(true);
  expect(current.dir).toBe(dir);
  if (dir === -1) expect(current.distM).toBeLessThan(480);
  else expect(current.distM).toBeGreaterThan(520);
}

describe('junction reattachment during sharp turns', () => {
  it('a) attaches from the end of B to A heading west after turning beyond 90 degrees', () => {
    const network = tJunction();
    expectSharpExit(start(network), context(network), -1);
  });

  it('b) attaches symmetrically from B to A heading east after turning beyond 90 degrees', () => {
    const network = tJunction();
    expectSharpExit(start(network, 'b', 299.5, SHARP_TURN), context(network), 1);
  });

  it('c) attaches to A westbound after pivoting at rest on B and then accelerating', () => {
    const network = tJunction();
    const ctx = context(network);
    const aimed = pivotLeft(start(network, 'b', 299.5, 0, 0), ctx);
    expectSharpExit(aimed.state, ctx, -1, 200 - aimed.steps);
  });

  it('d) stays on B when departing sideways 50 m from the junction', () => {
    const network = tJunction();
    const ctx = context(network);
    let current = start(network, 'b', 250, -Math.PI / 2);
    for (let i = 0; i < 100; i++) {
      current = stepSteerRide(current, fullThrottle, ctx).state;
      expect(current.segmentId).toBe('b');
    }
  });

  it('e) never attaches to geometrically nearby A without a connecting junction', () => {
    const network = tJunction(false);
    const ctx = context(network);
    let current = start(network);
    for (let i = 0; i < 200; i++) {
      current = stepSteerRide(current, fullThrottle, ctx).state;
      expect(current.segmentId).toBe('b');
    }
  });

  it('f) stays eastbound on A while riding on its surface past the junction', () => {
    const network = tJunction();
    const ctx = context(network);
    let current = start(network, 'a', 490, Math.PI / 2, 8);
    for (let i = 0; i < 60; i++) {
      const previousM = current.distM;
      const result = stepSteerRide(current, fullThrottle, ctx);
      current = result.state;
      expect(current.segmentId).toBe('a');
      expect(current.dir).toBe(1);
      expect(current.distM).toBeGreaterThan(previousM);
      expect(result.surface).toBe('road');
    }
  });

  it('g) preserves the existing endpoint crossing from B onto A without going offroad', () => {
    const network = tJunction();
    const ctx = context(network);
    let current = start(network, 'b', 290, -0.3, 8);
    for (let i = 0; i < 200; i++) {
      const result = stepSteerRide(current, fullThrottle, ctx);
      current = result.state;
      expect(result.surface).not.toBe('offroad');
      if (current.segmentId === 'a') break;
    }
    expect(current.segmentId).toBe('a');
  });
});
