import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { junctionExits, type JunctionExit } from '../network/position.ts';
import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import { stepRide, type MotorbikeParams, type RideInput } from './motorbike.ts';
import {
  preferSameSegment,
  stepNetworkRide,
  UTURN_MAX_SPEED_MPS,
  uTurnRide,
  type NetRideContext,
  type NetRideState,
} from './network-ride.ts';

// Each leg is straight, with samples at most 10 m apart.
function segment(id: string, vertices: [number, number][]): NetworkSegment {
  const points: NetworkSegment['points'] = [];
  let distM = 0;
  for (let leg = 1; leg < vertices.length; leg++) {
    const [x, y] = vertices[leg - 1]!;
    const [endX, endY] = vertices[leg]!;
    const lengthM = Math.hypot(endX - x, endY - y);
    const count = Math.ceil(lengthM / 10);
    for (let i = leg === 1 ? 0 : 1; i <= count; i++) {
      const px = x + ((endX - x) * i) / count;
      const py = y + ((endY - y) * i) / count;
      points.push({
        lat: py / 111_320,
        lon: px / 111_320,
        x: px,
        y: py,
        elevM: 100,
        distM: distM + (lengthM * i) / count,
      });
    }
    distM += lengthM;
  }
  return { id, name: id, lengthM: distM, points, stops: [] };
}

function fixture(): RoadNetwork {
  const angle = (40 * Math.PI) / 180;
  return {
    schemaVersion: 1,
    id: 'ride-network',
    name: 'Synthetic riding network',
    attribution: ['Synthetic test data'],
    generatedAt: '2026-01-01T00:00:00Z',
    origin: { lat: 0, lon: 0 },
    segments: [
      segment('main', [
        [0, 0],
        [40, 0],
        [40 + 40 * Math.cos(angle), 40 * Math.sin(angle)],
      ]),
      segment('branch', [
        [40, 0],
        [70, 0],
      ]),
    ],
    junctions: [
      {
        id: 'fork',
        attachments: [
          { segmentId: 'main', distM: 40 },
          { segmentId: 'branch', distM: 0 },
        ],
      },
    ],
  };
}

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
const input: RideInput = { throttle: 0.4, brake: 0.1, steer: 0.25 };

function state(overrides: Partial<NetRideState> = {}): NetRideState {
  return {
    segmentId: 'main',
    distM: 20,
    dir: 1,
    odometerM: 123,
    lateralM: 0.4,
    speedMps: 10,
    leanRad: 0.05,
    ...overrides,
  };
}

function context(overrides: Partial<NetRideContext> = {}): NetRideContext {
  return {
    dtS: 0.1,
    network: fixture(),
    roadHalfWidthM: 2,
    params,
    gradeAt: () => 0,
    curvatureAt: () => 0,
    ...overrides,
  };
}

function reference(start: NetRideState, ctx: NetRideContext, grade = 0, curvaturePerM = 0) {
  return stepRide(start, input, {
    dtS: ctx.dtS,
    grade,
    curvaturePerM,
    routeLengthM: 1e9,
    roadHalfWidthM: ctx.roadHalfWidthM,
    params: ctx.params,
  });
}

describe('network ride acceptance', () => {
  it('1. forward riding matches stepRide and adds its full distance to the odometer', () => {
    const start = state();
    const ctx = context({ gradeAt: () => 0.08, curvatureAt: () => 0.03 });
    const expected = reference(start, ctx, 0.08, 0.03);
    const result = stepNetworkRide(start, input, ctx);
    expect(result.state.segmentId).toBe('main');
    expect(result.state.dir).toBe(1);
    expect(result.state.speedMps).toBe(expected.speedMps);
    expect(result.state.leanRad).toBe(expected.leanRad);
    expect(result.state.lateralM).toBe(expected.lateralM);
    expect(result.state.distM).toBeCloseTo(expected.distM, 10);
    expect(result.state.odometerM).toBeCloseTo(start.odometerM + expected.distM - start.distM, 10);
    expect(result.blocked).toBe(false);
    expect(result.crossedJunctionIds).toEqual([]);
  });

  it('2. reverse riding decreases distance and reverses grade and curvature signs', () => {
    const start = state({ dir: -1, leanRad: 0 });
    const ctx = context({ gradeAt: () => 0.08, curvatureAt: () => 0.03 });
    const expected = reference(start, ctx, -0.08, -0.03);
    const travelledM = expected.distM - start.distM;
    const result = stepNetworkRide(start, input, ctx);
    expect(result.state.segmentId).toBe('main');
    expect(result.state.dir).toBe(-1);
    expect(result.state.distM).toBeCloseTo(start.distM - travelledM, 10);
    expect(result.state.odometerM).toBeCloseTo(start.odometerM + travelledM, 10);
    expect(result.state.speedMps).toBe(expected.speedMps);
    expect(result.state.leanRad).toBe(expected.leanRad);
    expect(result.state.lateralM).toBe(expected.lateralM);
    expect(result.blocked).toBe(false);
    expect(result.crossedJunctionIds).toEqual([]);
  });

  it('3. defaults to the same segment despite a 40 degree bend and a straight branch', () => {
    const start = state({ distM: 39 });
    const ctx = context();
    const exits = junctionExits(ctx.network, 'fork', { ...start, distM: 40 });
    expect(exits.map((exit) => exit.segmentId)).toEqual(['branch', 'main']);
    expect(exits[1]?.headingDeltaRad).toBeCloseTo((40 * Math.PI) / 180, 8);
    const expected = reference(start, ctx);
    const result = stepNetworkRide(start, input, ctx);
    expect(result.state.segmentId).toBe('main');
    expect(result.state.dir).toBe(1);
    expect(result.state.distM).toBeCloseTo(expected.distM, 10);
    expect(result.state.odometerM).toBeCloseTo(start.odometerM + expected.distM - start.distM, 10);
    expect(result.crossedJunctionIds).toEqual(['fork']);
    expect(result.blocked).toBe(false);
  });

  it('4. an explicit chooser takes the branch and carries the remaining distance', () => {
    const start = state({ distM: 39 });
    const ctx = context({
      choose: (exits: JunctionExit[]) => exits.find((exit) => exit.segmentId === 'branch'),
    });
    const travelledM = reference(start, ctx).distM - start.distM;
    const result = stepNetworkRide(start, input, ctx);
    expect(result.state.segmentId).toBe('branch');
    expect(result.state.dir).toBe(1);
    expect(result.state.distM).toBeCloseTo(travelledM - 1, 10);
    expect(result.state.odometerM).toBeCloseTo(start.odometerM + travelledM, 10);
    expect(result.crossedJunctionIds).toEqual(['fork']);
    expect(result.blocked).toBe(false);
  });

  it.each([1, -1] as const)(
    '5. stops at a dead end in direction %s and counts only actual travel',
    (dir) => {
      const start = state({ segmentId: 'branch', dir, distM: dir === 1 ? 29 : 1 });
      // Reverse endpoint is the unconnected start of main.
      if (dir === -1) start.segmentId = 'main';
      const result = stepNetworkRide(start, input, context());
      expect(result.state.segmentId).toBe(start.segmentId);
      expect(result.state.distM).toBe(dir === 1 ? 30 : 0);
      expect(result.state.speedMps).toBe(0);
      expect(result.state.odometerM).toBeCloseTo(start.odometerM + 1, 10);
      expect(result.blocked).toBe(true);
      expect(result.crossedJunctionIds).toEqual([]);
    },
  );

  it.each([0, 1.5])(
    '6. a U-turn at speed %s preserves physical position and odometer',
    (speedMps) => {
      expect(UTURN_MAX_SPEED_MPS).toBe(1.5);
      for (const dir of [1, -1] as const) {
        const start = state({ dir, speedMps });
        expect(uTurnRide(start)).toEqual({
          ...start,
          dir: dir === 1 ? -1 : 1,
          lateralM: -start.lateralM,
          speedMps: 0,
          leanRad: 0,
        });
      }
    },
  );

  it('6. a U-turn above 1.5 m/s leaves every state field unchanged', () => {
    const start = state({ speedMps: 1.500001 });
    expect(uTurnRide(start)).toEqual(start);
  });

  it.each([1, -1] as const)(
    '7. prefers the same segment in incoming direction %s; otherwise first or undefined',
    (dir) => {
      const net = fixture();
      const exits = junctionExits(net, 'fork', { segmentId: 'main', distM: 40, dir });
      const same = exits.find((exit) => exit.segmentId === 'main');
      expect(same?.dir).toBe(dir);
      expect(preferSameSegment('main')(exits)).toEqual(same);
      const branches = exits.filter((exit) => exit.segmentId !== 'main');
      expect(preferSameSegment('missing')(branches)).toEqual(branches[0]);
      expect(preferSameSegment('main')([])).toBe(undefined);
    },
  );

  it('8. throws Error for an unknown segment and RangeError for throttle above one', () => {
    expect(() => stepNetworkRide(state({ segmentId: 'missing' }), input, context())).toThrow(Error);
    expect(() => stepNetworkRide(state(), { ...input, throttle: 1.01 }, context())).toThrow(
      RangeError,
    );
  });

  it('9. random steps, U-turns and exit choices preserve network and riding invariants', () => {
    const unit = fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true });
    const action = fc.record({
      throttle: unit,
      brake: unit,
      steer: fc.double({ min: -1, max: 1, noNaN: true, noDefaultInfinity: true }),
      dtS: fc.double({ min: 0, max: 0.1, noNaN: true, noDefaultInfinity: true }),
      turn: fc.boolean(),
      exitIndex: fc.nat({ max: 20 }),
    });
    fc.assert(
      fc.property(fc.array(action, { minLength: 20, maxLength: 200 }), (actions) => {
        const network = fixture();
        let current = state({ distM: 39 });
        const check = (next: NetRideState, previous: NetRideState): void => {
          const road = network.segments.find((entry) => entry.id === next.segmentId);
          if (!road) throw new Error(`Unknown output segment: ${next.segmentId}`);
          expect(next.distM).toBeGreaterThanOrEqual(0);
          expect(next.distM).toBeLessThanOrEqual(road.lengthM);
          expect(next.odometerM).toBeGreaterThanOrEqual(previous.odometerM);
          expect(Math.abs(next.lateralM)).toBeLessThanOrEqual(2);
          expect(next.speedMps).toBeGreaterThanOrEqual(0);
        };
        for (const action of actions) {
          if (action.turn) {
            const turned = uTurnRide(current);
            check(turned, current);
            current = turned;
          }
          const result = stepNetworkRide(
            current,
            action,
            context({
              network,
              dtS: action.dtS,
              choose: (exits: JunctionExit[]) =>
                exits.length === 0 ? undefined : exits[action.exitIndex % exits.length],
            }),
          );
          check(result.state, current);
          current = result.state;
        }
      }),
      { numRuns: 100 },
    );
  });

  it('10. keeps the current segment preference across multiple junctions', () => {
    const network: RoadNetwork = {
      ...fixture(),
      segments: [
        segment('A', [
          [0, 0],
          [10, 0],
        ]),
        // B bends left at j2 while C continues straight east, so only a tracked preference keeps B.
        segment('B', [
          [10, 0],
          [60, 0],
          [60, 40],
        ]),
        segment('C', [
          [60, 0],
          [100, 0],
        ]),
      ],
      junctions: [
        {
          id: 'j1',
          attachments: [
            { segmentId: 'A', distM: 10 },
            { segmentId: 'B', distM: 0 },
          ],
        },
        {
          id: 'j2',
          attachments: [
            { segmentId: 'B', distM: 50 },
            { segmentId: 'C', distM: 0 },
          ],
        },
      ],
    };
    const start = state({ segmentId: 'A', distM: 9, speedMps: 190 });
    const result = stepNetworkRide(
      start,
      input,
      context({ network, dtS: 1, params: { ...params, maxSpeedMps: 200 } }),
    );
    expect(result.state.segmentId).toBe('B');
    expect(result.crossedJunctionIds).toEqual(['j1', 'j2']);
  });

  it.each([1, -1] as const)(
    '11. blocks when arriving exactly at a dead-end endpoint in direction %s',
    (dir) => {
      const network = fixture();
      const road = network.segments.find((entry) => entry.id === (dir === 1 ? 'branch' : 'main'))!;
      const ctx = context({ network });
      const segmentId = dir === 1 ? 'branch' : 'main';
      const referenceStart = state({ segmentId, dir, distM: 0 });
      const expected = reference(referenceStart, ctx);
      const distance = expected.distM;
      const start = state({
        segmentId,
        dir,
        distM: dir === 1 ? road.lengthM - distance : distance,
      });
      const result = stepNetworkRide(start, input, ctx);
      expect(result.state.distM).toBe(dir === 1 ? road.lengthM : 0);
      expect(result.state.speedMps).toBe(0);
      expect(result.blocked).toBe(true);
    },
  );

  it('12. does not stop when arriving exactly at an endpoint with a junction', () => {
    const network = fixture();
    const ctx = context({ network });
    const distance = reference(state({ distM: 0 }), ctx).distM;
    const start = state({ distM: 40 - distance });
    const expected = reference(start, ctx);
    const result = stepNetworkRide(start, input, ctx);
    expect(result.state.distM).toBe(40);
    expect(result.state.speedMps).toBe(expected.speedMps);
    expect(result.blocked).toBe(false);
  });
});
