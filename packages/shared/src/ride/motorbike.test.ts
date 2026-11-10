import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  MAX_STEP_S,
  SPEED_SCALE,
  stepRide,
  type MotorbikeParams,
  type RideContext,
  type RideInput,
  type RideState,
} from './motorbike.ts';

const params: MotorbikeParams = {
  maxSpeedMps: 20,
  accelMps2: 3,
  brakeDecelMps2: 8,
  dragDecelMps2: 0.25,
  gradeSpeedFactor: 3,
  steerRateMps: 2,
  maxLeanRad: 0.6,
  leanRatePerS: 1.2,
};
const idle: RideInput = { throttle: 0, brake: 0, steer: 0 };
const fullThrottle: RideInput = { ...idle, throttle: 1 };
const stopped: RideState = { distM: 100, lateralM: 0, speedMps: 0, leanRad: 0 };
const context: RideContext = {
  dtS: 1 / 60,
  grade: 0,
  curvaturePerM: 0,
  routeLengthM: 100_000,
  roadHalfWidthM: 3,
  params,
};

function simulate(state: RideState, input: RideInput, ctx: RideContext, steps: number): RideState {
  let current = state;
  for (let i = 0; i < steps; i += 1) current = stepRide(current, input, ctx);
  return current;
}

// Wait beyond the full lean travel time without prescribing the integration method.
const settleSteps = Math.ceil((2 * params.maxLeanRad) / params.leanRatePerS / context.dtS) + 5;
const signedDirections = [-1, 1] as const;

describe('stepRide acceptance', () => {
  it('keeps a stopped motorcycle still on level ground', () => {
    expect(stepRide(stopped, idle, context)).toEqual(stopped);
  });

  it('accelerates under full throttle and approaches vmax after 60 seconds', () => {
    const first = stepRide(stopped, fullThrottle, context);
    expect(first.speedMps).toBeGreaterThan(0);
    let current = stopped;
    for (let i = 0; i < 60 * 60; i += 1) {
      current = stepRide(current, fullThrottle, context);
      expect(current.speedMps).toBeGreaterThanOrEqual(0);
      expect(current.speedMps).toBeLessThanOrEqual(params.maxSpeedMps);
    }
    expect(current.speedMps).toBeCloseTo(params.maxSpeedMps, 1);
  });

  it('brakes proportionally harder at brake=1 than at brake=0.3', () => {
    const moving = { ...stopped, speedMps: 15 };
    const light = stepRide(moving, { ...idle, brake: 0.3 }, context);
    const hard = stepRide(moving, { ...idle, brake: 1 }, context);
    expect(light.speedMps).toBeLessThan(15);
    expect(hard.speedMps).toBeLessThan(light.speedMps);
    // Remove drag to isolate the specified proportional brake deceleration.
    const ctx = { ...context, params: { ...params, dragDecelMps2: 0 } };
    const lightOnly = stepRide(moving, { ...idle, brake: 0.3 }, ctx);
    const hardOnly = stepRide(moving, { ...idle, brake: 1 }, ctx);
    expect(lightOnly.speedMps).toBeCloseTo(15 - params.brakeDecelMps2 * 0.3 * ctx.dtS, 8);
    expect(hardOnly.speedMps).toBeCloseTo(15 - params.brakeDecelMps2 * ctx.dtS, 8);
  });

  it('brakes to zero without reversing, even when braking continues', () => {
    let current = { ...stopped, speedMps: 5 };
    for (let i = 0; i < 10 * 60; i += 1) {
      const next = stepRide(current, { ...idle, brake: 1 }, context);
      expect(next.speedMps).toBeGreaterThanOrEqual(0);
      expect(next.speedMps).toBeLessThanOrEqual(current.speedMps);
      expect(next.distM).toBeGreaterThanOrEqual(current.distM);
      current = next;
    }
    expect(current.speedMps).toBe(0);
  });

  it('settles to a lower uphill speed than on level ground at full throttle', () => {
    const flat = simulate(stopped, fullThrottle, context, 60 * 60);
    const uphillCtx = { ...context, grade: 0.12 };
    const uphill = simulate(stopped, fullThrottle, uphillCtx, 60 * 60);
    const later = simulate(uphill, fullThrottle, uphillCtx, 10 * 60);
    const uphillCap = params.maxSpeedMps * Math.max(0.2, 1 - params.gradeSpeedFactor * 0.12);
    expect(uphill.speedMps).toBeGreaterThan(0);
    expect(uphill.speedMps).toBeLessThan(flat.speedMps);
    expect(uphill.speedMps).toBeLessThanOrEqual(uphillCap);
    expect(later.speedMps).toBeCloseTo(uphill.speedMps, 2);
  });

  it('loses more speed coasting uphill than coasting on level ground', () => {
    const moving = { ...stopped, speedMps: 5 };
    const flat = stepRide(moving, idle, context);
    const uphill = stepRide(moving, idle, { ...context, grade: 0.12 });
    expect(uphill.speedMps).toBeLessThan(flat.speedMps);
    expect(uphill.speedMps).toBeGreaterThanOrEqual(0);
  });

  it('gains speed coasting downhill from 5 m/s, bounded by vmax', () => {
    const ctx = { ...context, grade: -0.1 };
    let current = { ...stopped, speedMps: 5 };
    expect(stepRide(current, idle, ctx).speedMps).toBeGreaterThan(5);
    for (let i = 0; i < 60 * 60; i += 1) {
      const next = stepRide(current, idle, ctx);
      expect(next.speedMps).toBeGreaterThanOrEqual(current.speedMps);
      expect(next.speedMps).toBeLessThanOrEqual(params.maxSpeedMps);
      current = next;
    }
    expect(current.speedMps).toBeGreaterThan(5);
  });

  it('coasts progressively to zero on level ground and stays there', () => {
    let current = { ...stopped, speedMps: 5 };
    expect(stepRide(current, idle, context).speedMps).toBeLessThan(5);
    for (let i = 0; i < 30 * 60; i += 1) {
      const next = stepRide(current, idle, context);
      expect(next.speedMps).toBeGreaterThanOrEqual(0);
      expect(next.speedMps).toBeLessThanOrEqual(current.speedMps);
      current = next;
    }
    expect(current.speedMps).toBe(0);
    expect(stepRide(current, idle, context).speedMps).toBe(0);
  });

  it.each(signedDirections)('steers laterally in direction %s while moving', (direction) => {
    const next = stepRide({ ...stopped, speedMps: 10 }, { ...idle, steer: direction }, context);
    expect(direction * next.lateralM).toBeGreaterThan(0);
  });

  it.each(signedDirections)('does not move laterally at rest with steer=%s', (steer) => {
    const state = { ...stopped, lateralM: 0.75 };
    expect(stepRide(state, { ...idle, steer }, context).lateralM).toBeCloseTo(0.75, 10);
  });

  it('steers faster laterally at higher speed, proportional to speed', () => {
    const ctx = { ...context, params: { ...params, dragDecelMps2: 0 } };
    const slow = stepRide({ ...stopped, speedMps: 5 }, { ...idle, steer: 1 }, ctx);
    const fast = stepRide({ ...stopped, speedMps: 10 }, { ...idle, steer: 1 }, ctx);
    expect(slow.lateralM).toBeGreaterThan(0);
    expect(fast.lateralM).toBeCloseTo(2 * slow.lateralM, 8);
    const max = stepRide(
      { ...stopped, speedMps: params.maxSpeedMps },
      { ...fullThrottle, steer: 1 },
      ctx,
    );
    expect(max.lateralM).toBeCloseTo(params.steerRateMps * ctx.dtS, 8);
  });

  it.each(signedDirections)('clamps lateral movement at road edge %s', (direction) => {
    let current = { ...stopped, speedMps: params.maxSpeedMps };
    for (let i = 0; i < 5 * 60; i += 1) {
      current = stepRide(current, { ...fullThrottle, steer: direction }, context);
      expect(Math.abs(current.lateralM)).toBeLessThanOrEqual(context.roadHalfWidthM);
    }
    expect(current.lateralM).toBeCloseTo(direction * context.roadHalfWidthM, 8);
  });

  it.each(signedDirections)('leans with road curvature of sign %s', (direction) => {
    const ctx = { ...context, curvaturePerM: direction * 0.01 };
    const next = simulate({ ...stopped, speedMps: 10 }, fullThrottle, ctx, settleSteps);
    expect(direction * next.leanRad).toBeGreaterThan(0);
    expect(Math.abs(next.leanRad)).toBeLessThanOrEqual(params.maxLeanRad);
  });

  it.each(signedDirections)('leans with steer of sign %s on a straight road', (steer) => {
    const next = simulate(
      { ...stopped, speedMps: 10 },
      { ...fullThrottle, steer },
      context,
      settleSteps,
    );
    expect(steer * next.leanRad).toBeGreaterThan(0);
    expect(Math.abs(next.leanRad)).toBeLessThanOrEqual(params.maxLeanRad);
  });

  it('leans more at higher speed on the same curve and follows atan(v²κ/g)', () => {
    const ctx = {
      ...context,
      curvaturePerM: 0.01,
      params: { ...params, dragDecelMps2: 0 },
    };
    const slow = simulate({ ...stopped, speedMps: 5 }, idle, ctx, settleSteps);
    const fast = simulate({ ...stopped, speedMps: 10 }, idle, ctx, settleSteps);
    expect(slow.leanRad).toBeGreaterThan(0);
    expect(fast.leanRad).toBeGreaterThan(slow.leanRad);
    // Tolerance accepts conventional g=9.8 or 9.81 without fixing a private constant.
    expect(slow.leanRad).toBeCloseTo(Math.atan((5 ** 2 * ctx.curvaturePerM) / 9.81), 3);
    expect(fast.leanRad).toBeCloseTo(Math.atan((10 ** 2 * ctx.curvaturePerM) / 9.81), 3);
  });

  it('leans more from steering at higher speed before reaching the lean cap', () => {
    const ctx = { ...context, params: { ...params, dragDecelMps2: 0 } };
    const input = { ...idle, steer: 0.05 };
    const slow = simulate({ ...stopped, speedMps: 2 }, input, ctx, settleSteps);
    const fast = simulate({ ...stopped, speedMps: 4 }, input, ctx, settleSteps);
    expect(slow.leanRad).toBeGreaterThan(0);
    expect(fast.leanRad).toBeGreaterThan(slow.leanRad);
    expect(fast.leanRad).toBeLessThanOrEqual(params.maxLeanRad);
  });

  it.each(signedDirections)('caps lean during an extreme curve in direction %s', (direction) => {
    const ctx = { ...context, curvaturePerM: direction };
    let current = { ...stopped, speedMps: params.maxSpeedMps };
    for (let i = 0; i < settleSteps; i += 1) {
      const next = stepRide(current, { ...fullThrottle, steer: direction }, ctx);
      expect(Math.abs(next.leanRad)).toBeLessThanOrEqual(params.maxLeanRad);
      expect(Math.abs(next.leanRad - current.leanRad)).toBeLessThanOrEqual(
        params.leanRatePerS * ctx.dtS + 1e-12,
      );
      current = next;
    }
    expect(current.leanRad).toBeCloseTo(direction * params.maxLeanRad, 8);
  });

  it.each(signedDirections)('relaxes lean gradually to zero at rest from sign %s', (direction) => {
    const state = { ...stopped, leanRad: direction * params.maxLeanRad };
    // Even curvature and steering must not sustain lean at zero speed.
    const ctx = { ...context, curvaturePerM: direction * 0.1 };
    const input = { ...idle, steer: direction };
    const first = stepRide(state, input, ctx);
    expect(Math.abs(first.leanRad)).toBeGreaterThan(0);
    expect(Math.abs(first.leanRad)).toBeLessThan(Math.abs(state.leanRad));
    expect(Math.abs(first.leanRad - state.leanRad)).toBeLessThanOrEqual(
      params.leanRatePerS * ctx.dtS + 1e-12,
    );
    const steps = Math.ceil(params.maxLeanRad / params.leanRatePerS / ctx.dtS) + 5;
    expect(simulate(state, input, ctx, steps).leanRad).toBeCloseTo(0, 10);
  });

  it('clamps negative distance to the start of the route', () => {
    expect(stepRide({ ...stopped, distM: -1 }, idle, context).distM).toBe(0);
  });

  it('clamps an overshoot to the destination and stops immediately', () => {
    const ctx = { ...context, routeLengthM: 100 };
    const state = { ...stopped, distM: 99.99, speedMps: params.maxSpeedMps };
    const end = stepRide(state, fullThrottle, ctx);
    expect(end.distM).toBe(100);
    expect(end.speedMps).toBe(0);
    const later = simulate(end, fullThrottle, ctx, 60);
    expect(later.distM).toBe(100);
    expect(later.speedMps).toBe(0);
  });

  it.each([100, 101])('stops at the destination when starting at distM=%s', (distM) => {
    const next = stepRide({ ...stopped, distM, speedMps: 10 }, fullThrottle, {
      ...context,
      routeLengthM: 100,
    });
    expect(next.distM).toBe(100);
    expect(next.speedMps).toBe(0);
  });

  it.each([0.11, 1, 60])('clamps dtS=%s to MAX_STEP_S for the entire state', (dtS) => {
    const state = { ...stopped, speedMps: 8, leanRad: -0.2 };
    const input = { throttle: 0.7, brake: 0.1, steer: 0.4 };
    const ctx = { ...context, grade: 0.08, curvaturePerM: 0.02 };
    expect(stepRide(state, input, { ...ctx, dtS })).toEqual(
      stepRide(state, input, { ...ctx, dtS: MAX_STEP_S }),
    );
  });

  it('advances distance by real speed times SPEED_SCALE times dt at vmax', () => {
    const state = { ...stopped, speedMps: params.maxSpeedMps };
    const next = stepRide(state, fullThrottle, context);
    expect(SPEED_SCALE).toBe(3);
    expect(MAX_STEP_S).toBe(0.1);
    expect(next.speedMps).toBeCloseTo(params.maxSpeedMps, 8);
    expect(next.distM - state.distM).toBeCloseTo(params.maxSpeedMps * SPEED_SCALE * context.dtS, 8);
  });

  it.each([-0.01, NaN, Infinity])('rejects invalid dtS=%s with RangeError', (dtS) => {
    expect(() => stepRide(stopped, idle, { ...context, dtS })).toThrow(RangeError);
  });

  const invalidInputs: RideInput[] = [
    { ...idle, throttle: -0.01 },
    { ...idle, throttle: 1.01 },
    { ...idle, throttle: NaN },
    { ...idle, brake: -0.01 },
    { ...idle, brake: 1.01 },
    { ...idle, brake: NaN },
    { ...idle, steer: -1.01 },
    { ...idle, steer: 1.01 },
    { ...idle, steer: NaN },
  ];
  it.each(invalidInputs)('rejects invalid control input %j with RangeError', (input) => {
    expect(() => stepRide(stopped, input, context)).toThrow(RangeError);
  });

  it.each<keyof RideState>(['distM', 'lateralM', 'speedMps', 'leanRad'])(
    'rejects NaN state.%s with RangeError',
    (field) => {
      expect(() => stepRide({ ...stopped, [field]: NaN }, idle, context)).toThrow(RangeError);
    },
  );

  it('does not mutate state, input, context or nested params and is deterministic', () => {
    const state = Object.freeze({ ...stopped, speedMps: 8, leanRad: 0.2 });
    const input = Object.freeze({ throttle: 0.8, brake: 0.1, steer: -0.4 });
    const ctx = Object.freeze({
      ...context,
      grade: 0.1,
      curvaturePerM: 0.02,
      params: Object.freeze({ ...params }),
    });
    const before = {
      state: { ...state },
      input: { ...input },
      ctx: { ...ctx, params: { ...ctx.params } },
    };
    const next = stepRide(state, input, ctx);
    expect({ state, input, ctx }).toEqual(before);
    expect(stepRide(state, input, ctx)).toEqual(next);
  });
});

const controlSequence = fc.array(
  fc.record({
    throttle: fc.integer({ min: 0, max: 100 }).map((value) => value / 100),
    brake: fc.integer({ min: 0, max: 100 }).map((value) => value / 100),
    steer: fc.integer({ min: -100, max: 100 }).map((value) => value / 100),
    dtS: fc.integer({ min: 1, max: 200 }).map((value) => value / 1000),
    grade: fc.integer({ min: -20, max: 20 }).map((value) => value / 100),
    curvaturePerM: fc.integer({ min: -20, max: 20 }).map((value) => value / 100),
  }),
  { minLength: 20, maxLength: 150 },
);

describe('stepRide properties', () => {
  it('bounds speed, lateral offset and lean after every random control in a sequence', () => {
    fc.assert(
      fc.property(
        controlSequence,
        fc.integer({ min: 0, max: 2000 }),
        fc.integer({ min: -300, max: 300 }),
        fc.integer({ min: -60, max: 60 }),
        (sequence, speed, lateral, lean) => {
          let state = {
            ...stopped,
            speedMps: speed / 100,
            lateralM: lateral / 100,
            leanRad: lean / 100,
          };
          for (const { dtS, grade, curvaturePerM, ...input } of sequence) {
            state = stepRide(state, input, { ...context, dtS, grade, curvaturePerM });
            expect(state.speedMps).toBeGreaterThanOrEqual(0);
            expect(state.speedMps).toBeLessThanOrEqual(params.maxSpeedMps);
            expect(Math.abs(state.lateralM)).toBeLessThanOrEqual(context.roadHalfWidthM);
            expect(Math.abs(state.leanRad)).toBeLessThanOrEqual(params.maxLeanRad);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('never reverses or passes the route end across random input sequences', () => {
    fc.assert(
      fc.property(
        controlSequence,
        fc.integer({ min: 0, max: 1000 }),
        fc.integer({ min: 0, max: 2000 }),
        (sequence, distance, speed) => {
          const routeLengthM = 10;
          let state = { ...stopped, distM: distance / 100, speedMps: speed / 100 };
          for (const { dtS, grade, curvaturePerM, ...input } of sequence) {
            const next = stepRide(state, input, {
              ...context,
              routeLengthM,
              dtS,
              grade,
              curvaturePerM,
            });
            expect(next.distM).toBeGreaterThanOrEqual(state.distM);
            expect(next.distM).toBeLessThanOrEqual(routeLengthM);
            if (next.distM === routeLengthM) expect(next.speedMps).toBe(0);
            state = next;
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
