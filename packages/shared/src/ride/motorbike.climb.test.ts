import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { stepRide, type MotorbikeParams, type RideContext, type RideState } from './motorbike.ts';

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
const context: RideContext = {
  dtS: 1 / 60,
  grade: 0,
  curvaturePerM: 0,
  routeLengthM: 100_000,
  roadHalfWidthM: 3,
  params,
};
const stopped: RideState = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
const fullThrottle = { throttle: 1, brake: 0, steer: 0 };

function uphillCap(grade: number): number {
  return params.maxSpeedMps * Math.max(0.2, 1 - params.gradeSpeedFactor * grade);
}

describe('stepRide climbing', () => {
  it.each([0.15, 0.2, 0.3])('climbs a grade of %s from rest without stalling', (grade) => {
    let state = stopped;
    for (let frame = 0; frame < 60 * 60; frame += 1) {
      const next = stepRide(state, fullThrottle, { ...context, grade });
      if (frame >= 60) expect(next.speedMps).toBeGreaterThanOrEqual(state.speedMps);
      expect(next.speedMps).toBeLessThanOrEqual(uphillCap(grade));
      state = next;
    }
    expect(state.speedMps).toBeGreaterThanOrEqual(0.9 * uphillCap(grade));
  });

  it('slows smoothly from flat cruising speed to the uphill cap', () => {
    const ctx = { ...context, grade: 0.12 };
    const cap = uphillCap(ctx.grade);
    const moving = { ...stopped, speedMps: params.maxSpeedMps };
    let state = stepRide(moving, fullThrottle, ctx);
    expect(state.speedMps).toBeLessThan(moving.speedMps);
    expect(moving.speedMps - state.speedMps).toBeLessThan(0.5);
    expect(state.speedMps).toBeGreaterThanOrEqual(cap - 1e-9);
    for (let frame = 1; frame < 30 * 60; frame += 1) {
      const next = stepRide(state, fullThrottle, ctx);
      expect(next.speedMps).toBeLessThanOrEqual(state.speedMps);
      expect(next.speedMps).toBeGreaterThanOrEqual(cap - 1e-9);
      state = next;
    }
    expect(Math.abs(state.speedMps - cap)).toBeLessThan(0.3);
  });

  it('still loses speed to gravity when coasting uphill', () => {
    const moving = { ...stopped, speedMps: 5 };
    const next = stepRide(moving, { throttle: 0, brake: 0, steer: 0 }, { ...context, grade: 0.2 });
    expect(next.speedMps).toBeLessThan(moving.speedMps);
    expect(next.speedMps).toBeGreaterThanOrEqual(0);
  });

  it('never loses speed below the cap under continuous full throttle', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 0.3, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (grade, initialSpeedFraction) => {
          const cap = uphillCap(grade);
          let state = { ...stopped, speedMps: cap * initialSpeedFraction };
          for (let frame = 0; frame < 60 * 60; frame += 1) {
            const next = stepRide(state, fullThrottle, { ...context, grade });
            if (
              (state.speedMps < cap && next.speedMps < state.speedMps) ||
              next.speedMps < 0 ||
              next.speedMps > params.maxSpeedMps ||
              !Number.isFinite(next.speedMps)
            ) {
              return false;
            }
            state = next;
          }
          return true;
        },
      ),
      { numRuns: 200 },
    );
  });
});
