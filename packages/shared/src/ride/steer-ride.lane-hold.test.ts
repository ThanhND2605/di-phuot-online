import { describe, expect, it } from 'vitest';

import { parseRoadNetwork, type NetworkSegment, type RoadNetwork } from '../network/schema.ts';
import { routeFrameAt } from '../world/route-frame.ts';
import { routeHeadingAt } from '../world/route-heading.ts';
import type { MotorbikeParams, RideInput } from './motorbike.ts';
import type { NetRideState } from './network-ride.ts';
import {
  initSteerRide,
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

// Keep complete sequences so bookkeeping is checked even when lane assertions fail.
function run(
  start: SteerRideState,
  inputs: readonly RideInput[],
  ctx: SteerRideContext,
): ReturnType<typeof stepSteerRide>[] {
  let current = start;
  return inputs.map((input) => {
    const result = stepSteerRide(current, input, ctx);
    current = result.state;
    return result;
  });
}
function repeated(input: RideInput, seconds: number): RideInput[] {
  return Array.from({ length: Math.round(seconds / DT) }, () => ({ ...input }));
}
function releaseRun(): ReturnType<typeof stepSteerRide>[] {
  const net = straight();
  return run(
    initSteerRide(net, legacy({ speedMps: 10 })),
    [...repeated({ ...idle, steer: 1 }, 0.2), ...repeated(idle, 8)],
    context(net, 1),
  );
}
function offsetRun(lateralM: number, curved: boolean): ReturnType<typeof stepSteerRide>[] {
  const net = curved ? arc() : straight();
  return run(
    initSteerRide(
      net,
      legacy({ lateralM, speedMps: curved ? 12 : 10, ...(curved ? { distM: 20 } : {}) }),
    ),
    repeated(curved ? cruise : idle, curved ? 30 : 10),
    context(net, 1),
  );
}
function unassistedRun(): ReturnType<typeof stepSteerRide>[] {
  const net = straight();
  const start = initSteerRide(net, legacy({ speedMps: 10 }));
  return run({ ...start, headingRad: start.headingRad + 5 * DEG }, repeated(idle, 1), context(net));
}
function offroadRun(): ReturnType<typeof stepSteerRide>[] {
  const net = straight();
  const start = initSteerRide(net, legacy({ lateralM: 10, speedMps: 5 }));
  return run({ ...start, headingRad: start.headingRad + 30 * DEG }, repeated(idle, 4), {
    ...context(net, 1),
    offRoad: { groundElevM: () => 100 },
  });
}

describe('lane hold acceptance', () => {
  it.each([2, -2])(
    '1. assist keeps the chosen straight-road offset %s m for 10 seconds',
    (offset) => {
      const net = straight();
      const road = net.segments[0];
      if (!road) throw new Error('Missing straight road fixture');
      for (const { state } of offsetRun(offset, false)) {
        expect(Math.abs(state.lateralM - offset)).toBeLessThanOrEqual(0.05);
        expect(
          angleError(state.headingRad, routeHeadingAt(road.points, state.distM)),
        ).toBeLessThanOrEqual(DEG);
      }
    },
  );

  it.each([1.5, -1.5])(
    '2. assist holds offset %s m on a radius-200 arc for 30 seconds',
    (offset) => {
      const states = offsetRun(offset, true).map((result) => result.state);
      const maxDrift = Math.max(...states.map((state) => Math.abs(state.lateralM - offset)));
      expect(maxDrift).toBeLessThan(1);
      for (const state of states) {
        expect(Math.abs(state.lateralM)).toBeLessThan(HALF_WIDTH + STEER_SHOULDER_M);
      }
    },
  );

  it('3. releasing right steer keeps the newly chosen lane for 8 seconds', () => {
    const results = releaseRun();
    const firstIdle = results[Math.round(0.2 / DT)];
    const final = results.at(-1);
    if (!firstIdle || !final) throw new Error('Missing release results');
    const held = firstIdle.state.lateralM;
    expect(Math.abs(held), `First idle lateral L = ${held} m`).toBeGreaterThanOrEqual(0.5);
    expect(
      Math.abs(final.state.lateralM - held),
      `L = ${held} m; final = ${final.state.lateralM} m`,
    ).toBeLessThanOrEqual(0.3);
  });

  it('4. zero assist preserves heading and increases lateral offset on every step', () => {
    let previousLateral = 0;
    for (const [index, { state }] of unassistedRun().entries()) {
      expect(
        Math.abs(state.headingRad - (Math.PI / 2 + 5 * DEG)),
        `Step ${index + 1}, t = ${(index + 1) * DT} s, lateral = ${state.lateralM} m; shoulder = ${HALF_WIDTH + STEER_SHOULDER_M} m`,
      ).toBeLessThanOrEqual(1e-9);
      expect(state.lateralM).toBeGreaterThan(previousLateral);
      previousLateral = state.lateralM;
    }
  });

  it('5. assist holds the chosen off-road lane and aligns with the road', () => {
    const net = straight();
    const road = net.segments[0];
    if (!road) throw new Error('Missing straight road fixture');
    const results = offroadRun();
    for (const result of results) {
      expect(result.surface).toBe('offroad');
      expect(result.state.holdLateralM).toBe(10);
    }
    // The start points 30° away from the road; only the settled pose after 4 s must align.
    const final = results.at(-1)?.state;
    if (!final) throw new Error('Missing off-road results');
    expect(
      angleError(final.headingRad, routeHeadingAt(road.points, final.distM)),
    ).toBeLessThanOrEqual(2 * DEG);
    expect(Math.abs(final.lateralM - 10)).toBeLessThanOrEqual(0.5);
  });

  it('6a. a missing hold defaults to the previous lateral offset', () => {
    const net = straight();
    const start = initSteerRide(net, legacy({ lateralM: 1.2, speedMps: 10 }));
    delete start.holdLateralM;
    const result = stepSteerRide(start, idle, context(net, 1));
    expect(result.state.holdLateralM).toBe(1.2);
  });

  it('6b. each steering step records its resulting lateral offset as the hold', () => {
    for (const { state } of releaseRun().slice(0, Math.round(0.2 / DT))) {
      expect(state.holdLateralM).toBe(state.lateralM);
    }
  });

  it('6c. a slow left U-turn resets the hold when direction flips', () => {
    const net = straight();
    let current = initSteerRide(net, legacy({ lateralM: 2.5, speedMps: 1 }));
    const ctx = context(net);
    let flips = 0;
    for (let i = 0; i < 20 / DT; i++) {
      const previous = current;
      current = stepSteerRide(current, { ...cruise, steer: LEFT }, ctx).state;
      if (current.dir !== previous.dir) {
        flips++;
        expect(current.holdLateralM).toBe(current.lateralM);
      }
    }
    expect(flips).toBeGreaterThan(0);
  });

  it('6d. every resulting hold in cases 1–5 is finite', () => {
    const results = [
      ...offsetRun(2, false),
      ...offsetRun(-2, false),
      ...offsetRun(1.5, true),
      ...offsetRun(-1.5, true),
      ...releaseRun(),
      ...unassistedRun(),
      ...offroadRun(),
    ];
    const invalidHolds = results.filter(({ state }) => !Number.isFinite(state.holdLateralM));
    expect(invalidHolds.length).toBe(0);
  });

  it('7. identical steer-and-release inputs produce deeply equal result sequences', () => {
    const first = releaseRun();
    expect(first).toHaveLength(Math.round((0.2 + 8) / DT));
    expect(releaseRun()).toEqual(first);
  });
});
