import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parseRoadNetwork, type NetworkSegment, type RoadNetwork } from '../network/schema.ts';
import {
  AUTOPILOT_ARRIVE_SPEED_MPS,
  AUTOPILOT_CRUISE_MPS,
  AUTOPILOT_DECEL_MPS2,
  AUTOPILOT_DOWNHILL_GAIN,
  AUTOPILOT_DOWNHILL_MIN,
  AUTOPILOT_LOOKAHEAD_M,
  AUTOPILOT_SAMPLE_M,
  AUTOPILOT_STOP_WINDOW_M,
  AUTOPILOT_TURN_MARGIN,
  autopilotCommand,
  autopilotTargetSpeed,
  type AutopilotContext,
} from './autopilot.ts';
import { SPEED_SCALE, type MotorbikeParams } from './motorbike.ts';
import { initSteerRide, minTurnRadiusM, type SteerRideState } from './steer-ride.ts';

// Same physical values as content's defaultMotorbike; shared cannot depend on content.
const params: MotorbikeParams = {
  maxSpeedMps: 16.7,
  accelMps2: 1.5,
  brakeDecelMps2: 5,
  dragDecelMps2: 0.3,
  gradeSpeedFactor: 3,
  steerRateMps: 1.5,
  maxLeanRad: 0.5,
  leanRatePerS: 1,
};
const CRUISE = 45 / 3.6;
const HALF_WIDTH = 2.9;

function segment(id = 'main', startY = 0): NetworkSegment {
  return {
    id,
    name: id,
    lengthM: 2000,
    stops: [],
    points: [0, 2000].map((distM) => ({
      x: 0,
      y: startY + distM,
      distM,
      elevM: 100,
      lat: 0,
      lon: 0,
    })),
  };
}
function network(connected = false): RoadNetwork {
  return parseRoadNetwork({
    schemaVersion: 1,
    id: 'autopilot-test',
    name: 'Autopilot test road',
    attribution: ['Synthetic test data'],
    generatedAt: '2026-12-05T00:00:00Z',
    origin: { lat: 0, lon: 0 },
    segments: connected ? [segment(), segment('next', 2000)] : [segment()],
    junctions: connected
      ? [
          {
            id: 'join',
            attachments: [
              { segmentId: 'main', distM: 2000 },
              { segmentId: 'next', distM: 0 },
            ],
          },
        ]
      : [],
  });
}
const road = network();
function context(overrides: Partial<AutopilotContext> = {}): AutopilotContext {
  return {
    network: road,
    params,
    roadHalfWidthM: HALF_WIDTH,
    gradeAt: () => 0,
    curvatureAt: () => 0,
    stops: [],
    skipStopIds: new Set<string>(),
    laneOffsetM: 1,
    ...overrides,
  };
}
function state(overrides: Partial<SteerRideState> = {}, net = road): SteerRideState {
  const base = initSteerRide(net, {
    segmentId: 'main',
    distM: 600,
    dir: 1,
    lateralM: 1,
    speedMps: 8,
    leanRad: 0,
    odometerM: 0,
    ...overrides,
  });
  return { ...base, ...overrides };
}
// Independent closed-form inverse of the speed-squared radius law, not a planner replica.
function curveSpeed(radiusM: number): number {
  return Math.min(CRUISE, Math.sqrt((0.7 * radiusM - 2.5) * 9.81 * Math.tan(params.maxLeanRad)));
}
const curveAt: AutopilotContext['curvatureAt'] = (_segment, distM) =>
  distM >= 1000 && distM <= 1100 ? 1 / 30 : 0;
const braking = (limit: number, distanceM: number): number =>
  Math.min(CRUISE, Math.sqrt(limit ** 2 + (2 * 2.5 * distanceM) / 3));

function assertControls(command: ReturnType<typeof autopilotCommand>): void {
  const { input, targetSpeedMps } = command;
  for (const value of [input.throttle, input.brake, input.steer, targetSpeedMps]) {
    expect(Number.isFinite(value)).toBe(true);
  }
  expect(input.throttle).toBeGreaterThanOrEqual(0);
  expect(input.throttle).toBeLessThanOrEqual(1);
  expect(input.brake).toBeGreaterThanOrEqual(0);
  expect(input.brake).toBeLessThanOrEqual(1);
  expect(input.steer).toBeGreaterThanOrEqual(-1);
  expect(input.steer).toBeLessThanOrEqual(1);
  expect(input.throttle * input.brake).toBe(0);
  expect(targetSpeedMps).toBeGreaterThanOrEqual(0);
  expect(targetSpeedMps).toBeLessThanOrEqual(CRUISE);
}

describe('autopilot acceptance on synthetic roads', () => {
  it('A1 cruises on level straight roads and respects the motorbike speed cap', () => {
    expect(autopilotTargetSpeed(state(), context())).toBeCloseTo(CRUISE, 6);
    expect(
      autopilotTargetSpeed(state(), context({ params: { ...params, maxSpeedMps: 10 } })),
    ).toBeCloseTo(10, 6);
    expect([
      AUTOPILOT_CRUISE_MPS,
      AUTOPILOT_LOOKAHEAD_M,
      AUTOPILOT_SAMPLE_M,
      AUTOPILOT_DECEL_MPS2,
      AUTOPILOT_TURN_MARGIN,
      AUTOPILOT_DOWNHILL_GAIN,
      AUTOPILOT_DOWNHILL_MIN,
      AUTOPILOT_STOP_WINDOW_M,
      AUTOPILOT_ARRIVE_SPEED_MPS,
      SPEED_SCALE,
    ]).toEqual([CRUISE, 200, 5, 2.5, 0.7, 3, 0.6, 40, 0.5, 3]);
  });

  it('A2 ignores distant bends and chooses the largest feasible speed inside a bend', () => {
    let previous = minTurnRadiusM(0, params);
    for (let speed = 0.1; speed <= CRUISE; speed += 0.1) {
      const radius = minTurnRadiusM(speed, params);
      expect(radius).toBeGreaterThan(previous);
      previous = radius;
    }
    const ctx = context({ curvatureAt: curveAt });
    expect(autopilotTargetSpeed(state(), ctx)).toBeCloseTo(CRUISE, 6);
    const target = autopilotTargetSpeed(state({ distM: 1050 }), ctx);
    expect(target).toBeCloseTo(curveSpeed(30), 6);
    expect(minTurnRadiusM(target, params)).toBeLessThanOrEqual(21 + 1e-6);
    if (target < CRUISE) expect(minTurnRadiusM(target + 0.2, params)).toBeGreaterThan(21);
  });

  it.each([0, 5])('A2 includes the isolated curvature sample at d=%s metres', (distance) => {
    const ctx = context({
      curvatureAt: (_segment, distM) =>
        distM >= 600 + distance && distM < 601 + distance ? 1 / 30 : 0,
    });
    const target = autopilotTargetSpeed(state(), ctx);
    expect(target).toBeCloseTo(braking(curveSpeed(30), distance), 3);
    expect(target).toBeLessThan(CRUISE);
  });

  it('A3 plans comfortable braking 30 road metres before a bend using SPEED_SCALE', () => {
    // At 50 m the bound is 13.508 m/s, above cruise. At 30 m it is 12.213 m/s.
    const target = autopilotTargetSpeed(state({ distM: 970 }), context({ curvatureAt: curveAt }));
    expect(target).toBeCloseTo(braking(curveSpeed(30), 30), 3);
    expect(target).toBeGreaterThan(curveSpeed(30));
    expect(target).toBeLessThan(CRUISE);
  });

  it('A4 never increases target speed for a tighter bend', () => {
    const current = state({ distM: 1050 });
    const tight = autopilotTargetSpeed(current, context({ curvatureAt: () => 1 / 20 }));
    const broad = autopilotTargetSpeed(current, context({ curvatureAt: () => 1 / 60 }));
    expect(tight).toBeLessThanOrEqual(broad);
  });

  it('A5 scans bends ahead in reverse and ignores bends behind the rider', () => {
    const ctx = context({ curvatureAt: curveAt });
    const reverse = autopilotTargetSpeed(state({ distM: 1130, dir: -1 }), ctx);
    expect(reverse).toBeCloseTo(braking(curveSpeed(30), 30), 3);
    expect(reverse).toBeCloseTo(autopilotTargetSpeed(state({ distM: 970 }), ctx), 6);
    expect(autopilotTargetSpeed(state({ distM: 1130 }), ctx)).toBeCloseTo(CRUISE, 6);
  });

  it.each([
    [-0.08, 1, 0.76],
    [0.08, 1, 1],
    [0.08, -1, 0.76],
    [-1, 1, 0.6],
  ] as const)('A6 applies directional grade %s with dir %s and factor %s', (grade, dir, factor) => {
    expect(autopilotTargetSpeed(state({ dir }), context({ gradeAt: () => grade }))).toBeCloseTo(
      CRUISE * factor,
      3,
    );
  });

  it.each([100, 60, 62])(
    'A7 brakes for a stop %s metres ahead, including off-grid distances',
    (distance) => {
      const ctx = context({ stops: [{ id: 'stop', distM: 600 + distance }] });
      expect(autopilotTargetSpeed(state(), ctx)).toBeCloseTo(braking(0, distance), 3);
      expect(autopilotCommand(state({ speedMps: 1 }), ctx).arrived).toBeNull();
    },
  );

  it('A7 ignores skipped stops and stops more than 40 metres behind', () => {
    expect(
      autopilotTargetSpeed(
        state(),
        context({ stops: [{ id: 'skip', distM: 660 }], skipStopIds: new Set(['skip']) }),
      ),
    ).toBeCloseTo(CRUISE, 6);
    expect(
      autopilotTargetSpeed(state(), context({ stops: [{ id: 'past', distM: 550 }] })),
    ).toBeCloseTo(CRUISE, 6);
  });

  it.each([1, -1] as const)(
    'A8 arrives after overshooting a stop by 10 metres with dir %s',
    (dir) => {
      const current = state({ dir, speedMps: 0.2 });
      const command = autopilotCommand(
        current,
        context({ stops: [{ id: 'stop', distM: 600 - 10 * dir }] }),
      );
      expect(command.arrived).toEqual({ kind: 'stop', stopId: 'stop' });
      expect(command.input.brake).toBe(1);
      expect(command.input.throttle).toBe(0);
      expect(command.targetSpeedMps).toBe(0);
    },
  );

  it('A8 selects the nearest stop for both braking and arrival regardless of list order', () => {
    const ctx = context({
      stops: [
        { id: 'far', distM: 630 },
        { id: 'near', distM: 610 },
      ],
    });
    expect(autopilotTargetSpeed(state(), ctx)).toBeCloseTo(braking(0, 10), 3);
    const command = autopilotCommand(state({ speedMps: 0.2 }), ctx);
    expect(command.arrived).toEqual({ kind: 'stop', stopId: 'near' });
    expect(command.input).toMatchObject({ brake: 1, throttle: 0 });
  });

  it('A8 excludes skipped stops from arrival and uses a strict arrival speed threshold', () => {
    const ctx = context({ stops: [{ id: 'skip', distM: 600 }], skipStopIds: new Set(['skip']) });
    expect(autopilotCommand(state({ speedMps: 0.2 }), ctx).arrived).toBeNull();
    expect(
      autopilotCommand(state({ speedMps: 0.5 }), { ...ctx, skipStopIds: new Set() }).arrived,
    ).toBeNull();
  });

  it.each([1, -1] as const)('A9 brakes 80 metres before a dead end with dir %s', (dir) => {
    const distM = dir === 1 ? 1920 : 80;
    const target = autopilotTargetSpeed(state({ distM, dir }), context());
    expect(target).toBeCloseTo(braking(0, 80), 3);
    expect(target).toBeLessThan(CRUISE);
    const command = autopilotCommand(
      state({ distM: dir === 1 ? 1990 : 10, dir, speedMps: 0.2 }),
      context(),
    );
    expect(command.arrived).toEqual({ kind: 'deadEnd' });
    expect(command.input).toMatchObject({ brake: 1, throttle: 0 });
  });

  it('A9 looks through a junction into the next segment without reporting a dead end', () => {
    const net = network(true);
    const current = state({ distM: 1970 }, net);
    const ctx = context({ network: net });
    expect(autopilotTargetSpeed(current, ctx)).toBeCloseTo(CRUISE, 6);
    expect(autopilotCommand(state({ distM: 1990, speedMps: 0.2 }, net), ctx).arrived).toBeNull();
    // A radius 5 m bend 30 m after the junction is restrictive 60 m away.
    const target = autopilotTargetSpeed(current, {
      ...ctx,
      curvatureAt: (seg, distM) => (seg.id === 'next' && distM >= 30 ? 1 / 5 : 0),
    });
    expect(target).toBeCloseTo(braking(curveSpeed(5), 60), 3);
    expect(target).toBeLessThan(CRUISE);
  });

  it('A9 prefers the same segment at an interior junction when scanning ahead', () => {
    const branch = segment('branch', 1000);
    const net = parseRoadNetwork({
      ...road,
      segments: [segment(), branch],
      junctions: [
        {
          id: 'branch-join',
          attachments: [
            { segmentId: 'branch', distM: 0 },
            { segmentId: 'main', distM: 1000 },
          ],
        },
      ],
    });
    const target = autopilotTargetSpeed(
      state({ distM: 950 }, net),
      context({ network: net, curvatureAt: (seg) => (seg.id === 'branch' ? 1 / 5 : 0) }),
    );
    expect(target).toBeCloseTo(CRUISE, 6);
  });

  it.each([0, 10] as const)(
    'A10 exclusively accelerates or brakes toward a target at speed %s',
    (speedMps) => {
      const command = autopilotCommand(state({ speedMps }), context({ curvatureAt: () => 1 / 20 }));
      assertControls(command);
      if (speedMps === 0) {
        expect(command.targetSpeedMps - speedMps).toBeGreaterThan(0.5);
        expect(command.input.throttle).toBeGreaterThan(0);
        expect(command.input.brake).toBe(0);
      } else {
        expect(speedMps - command.targetSpeedMps).toBeGreaterThan(0.5);
        expect(command.input.brake).toBeGreaterThan(0);
        expect(command.input.throttle).toBe(0);
      }
    },
  );

  it.each([1, -1] as const)('A11 steers toward the right-of-travel lane with dir %s', (dir) => {
    for (const error of [0, -2, 2]) {
      // initSteerRide uses the directed heading for world pose; lateralM stays positive right.
      const current = state({ dir, lateralM: 1 + error });
      const { input } = autopilotCommand(current, context());
      expect(input.steer).toBeGreaterThanOrEqual(-1);
      expect(input.steer).toBeLessThanOrEqual(1);
      if (error === 0) expect(Math.abs(input.steer)).toBeLessThanOrEqual(0.05);
      else if (error < 0) expect(input.steer).toBeGreaterThan(0.1);
      else expect(input.steer).toBeLessThan(-0.1);
    }
  });

  for (const field of ['speedMps', 'distM', 'lateralM', 'headingRad'] as const) {
    for (const value of [NaN, Infinity, -Infinity]) {
      it(`A12 rejects nonfinite ${field}=${value} with RangeError in both functions`, () => {
        const current = state();
        current[field] = value;
        expect(() => autopilotTargetSpeed(current, context())).toThrow(RangeError);
        expect(() => autopilotCommand(current, context())).toThrow(RangeError);
      });
    }
  }
  it('A12 rejects unknown segments with an Unknown segment error in both functions', () => {
    const current = { ...state(), segmentId: 'missing' };
    expect(() => autopilotTargetSpeed(current, context())).toThrow(/Unknown segment/);
    expect(() => autopilotCommand(current, context())).toThrow(/Unknown segment/);
  });
  it.each([-3, 3])(
    'A12 rejects out-of-road lane offset %s with RangeError in both functions',
    (laneOffsetM) => {
      const ctx = context({ laneOffsetM });
      expect(() => autopilotTargetSpeed(state(), ctx)).toThrow(RangeError);
      expect(() => autopilotCommand(state(), ctx)).toThrow(RangeError);
    },
  );
});

const finiteDouble = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });
const scenario = fc.record({
  distM: finiteDouble(300, 1700),
  speedMps: finiteDouble(0, 25),
  lateralM: finiteDouble(-HALF_WIDTH, HALF_WIDTH),
  headingError: finiteDouble(-0.5, 0.5),
  dir: fc.constantFrom(1 as const, -1 as const),
  profile: fc.array(
    fc.record({ curvature: finiteDouble(-0.1, 0.1), grade: finiteDouble(-0.2, 0.2) }),
    { minLength: 40, maxLength: 40 },
  ),
});
type Scenario = typeof scenario extends fc.Arbitrary<infer Value> ? Value : never;
function generated(sample: Scenario) {
  const current = state({
    distM: sample.distM,
    dir: sample.dir,
    lateralM: sample.lateralM,
    speedMps: sample.speedMps,
  });
  current.headingRad += sample.headingError;
  const at = (distM: number) => {
    const index = Math.max(0, Math.min(39, Math.floor(distM / 50)));
    const point = sample.profile[index];
    if (point === undefined) throw new Error(`Missing generated profile cell ${index}`);
    return point;
  };
  const ctx = context({
    curvatureAt: (_segment, distM) => at(distM).curvature,
    gradeAt: (_segment, distM) => at(distM).grade,
  });
  return { current, ctx };
}

describe('A13 autopilot properties', () => {
  it('returns finite bounded controls, exclusive pedals and bounded consistent target speed', () => {
    fc.assert(
      fc.property(scenario, (sample) => {
        const { current, ctx } = generated(sample);
        const command = autopilotCommand(current, ctx);
        assertControls(command);
        expect(command.targetSpeedMps).toBeCloseTo(autopilotTargetSpeed(current, ctx), 6);
      }),
      { numRuns: 100 },
    );
  });
  it('never increases target speed when every curvature magnitude increases', () => {
    fc.assert(
      fc.property(scenario, finiteDouble(1, 3), (sample, multiplier) => {
        const { current, ctx } = generated(sample);
        const before = autopilotTargetSpeed(current, ctx);
        const after = autopilotTargetSpeed(current, {
          ...ctx,
          curvatureAt: (seg, distM) => multiplier * ctx.curvatureAt(seg, distM),
        });
        expect(after).toBeLessThanOrEqual(before + 1e-9);
      }),
      { numRuns: 100 },
    );
  });
  it('never increases target speed when a stop is added ahead', () => {
    fc.assert(
      fc.property(scenario, finiteDouble(0, 200), (sample, distance) => {
        const { current, ctx } = generated(sample);
        const before = autopilotTargetSpeed(current, ctx);
        const after = autopilotTargetSpeed(current, {
          ...ctx,
          stops: [{ id: 'added', distM: current.distM + current.dir * distance }],
        });
        expect(after).toBeLessThanOrEqual(before + 1e-9);
      }),
      { numRuns: 100 },
    );
  });
});
