import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { applyRideLimits, shakeSteer, simInputFromRide } from './sim-bridge.ts';
import type { MotorbikeParams } from './motorbike.ts';
import type { RideLimits } from '../sim/types.ts';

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

const noLimits: RideLimits = {
  maxSpeedKmh: Number.POSITIVE_INFINITY,
  brakeMul: 1,
  steerShake: 0,
  visionBlur: 0,
};

describe('applyRideLimits acceptance', () => {
  it('converts a 10 km/h cap to m/s and halves brake deceleration', () => {
    const result = applyRideLimits(params, {
      ...noLimits,
      maxSpeedKmh: 10,
      brakeMul: 0.5,
    });
    expect(result.maxSpeedMps).toBeCloseTo(10 / 3.6, 12);
    expect(result.brakeDecelMps2).toBe(4);
    expect(result.accelMps2).toBe(params.accelMps2);
    expect(result).not.toBe(params);
  });

  it('preserves the speed cap for Infinity and does not increase fields', () => {
    const result = applyRideLimits(params, noLimits);
    expect(result.maxSpeedMps).toBe(params.maxSpeedMps);
    expect(result.brakeDecelMps2).toBe(params.brakeDecelMps2);
  });

  it('does not mutate frozen inputs', () => {
    const frozenParams = Object.freeze({ ...params });
    const frozenLimits = Object.freeze({ ...noLimits, maxSpeedKmh: 36, brakeMul: 0.5 });
    expect(applyRideLimits(frozenParams, frozenLimits).maxSpeedMps).toBe(10);
  });

  it.each([
    { maxSpeedKmh: Number.NaN, brakeMul: 1, steerShake: 0, visionBlur: 0 },
    { maxSpeedKmh: -1, brakeMul: 1, steerShake: 0, visionBlur: 0 },
    { maxSpeedKmh: 10, brakeMul: Number.NaN, steerShake: 0, visionBlur: 0 },
    { maxSpeedKmh: 10, brakeMul: -0.01, steerShake: 0, visionBlur: 0 },
    { maxSpeedKmh: 10, brakeMul: 1.01, steerShake: 0, visionBlur: 0 },
    { maxSpeedKmh: 10, brakeMul: 1, steerShake: Number.NaN, visionBlur: 0 },
    { maxSpeedKmh: 10, brakeMul: 1, steerShake: -0.01, visionBlur: 0 },
    { maxSpeedKmh: 10, brakeMul: 1, steerShake: 1.01, visionBlur: 0 },
    { maxSpeedKmh: 10, brakeMul: 1, steerShake: 0, visionBlur: Number.NaN },
    { maxSpeedKmh: 10, brakeMul: 1, steerShake: 0, visionBlur: -0.01 },
    { maxSpeedKmh: 10, brakeMul: 1, steerShake: 0, visionBlur: 1.01 },
  ] satisfies RideLimits[])('rejects invalid limits %#', (limits) => {
    expect(() => applyRideLimits(params, limits)).toThrow(RangeError);
  });

  it('never increases max speed or brake deceleration', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 200, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (maxSpeedKmh, brakeMul) => {
          const result = applyRideLimits(params, {
            ...noLimits,
            maxSpeedKmh,
            brakeMul,
          });
          expect(result.maxSpeedMps).toBeLessThanOrEqual(params.maxSpeedMps);
          expect(result.brakeDecelMps2).toBeLessThanOrEqual(params.brakeDecelMps2);
        },
      ),
    );
  });
});

describe('shakeSteer acceptance', () => {
  it('adds the specified shake at a quarter-period', () => {
    expect(shakeSteer(0, 1, 1 / (4 * 1.7))).toBeCloseTo(0.35, 12);
  });

  it('clamps the result to one', () => {
    expect(shakeSteer(0.9, 1, 1 / (4 * 1.7))).toBe(1);
  });

  it('returns steer exactly when shake is zero', () => {
    expect(shakeSteer(-0.37, 0, 12.5)).toBe(-0.37);
  });

  it.each([
    [1.01, 0, 0],
    [-1.01, 0, 0],
    [0, -0.01, 0],
    [0, 1.01, 0],
    [0, 0, Number.NaN],
    [0, 0, Number.POSITIVE_INFINITY],
  ])('rejects invalid steer inputs %#', (steer, shake, timeS) => {
    expect(() => shakeSteer(steer, shake, timeS)).toThrow(RangeError);
  });

  it('stays clamped and changes steer by at most the shake amplitude', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: -100, max: 100, noNaN: true }),
        (steer, shake, timeS) => {
          const result = shakeSteer(steer, shake, timeS);
          expect(result).toBeGreaterThanOrEqual(-1);
          expect(result).toBeLessThanOrEqual(1);
          expect(Math.abs(result - steer)).toBeLessThanOrEqual(0.35 * shake + 1e-12);
        },
      ),
    );
  });
});

const rideArgs = {
  prevDistM: 100,
  nextDistM: 103,
  realDtS: 0.2,
  speedMps: 5,
  grade: 0.1,
  brake: 0.25,
  roadRoughness: 0.4,
  raining: true,
  hasRaincoat: false,
  loadKg: 12,
};

describe('simInputFromRide acceptance', () => {
  it('converts real speed and copies simulation fields', () => {
    expect(simInputFromRide(rideArgs)).toEqual({
      realDtS: 0.2,
      distanceM: 3,
      speedKmh: 18,
      grade: 0.1,
      brake: 0.25,
      roadRoughness: 0.4,
      raining: true,
      hasRaincoat: false,
      activity: 'riding',
      loadKg: 12,
    });
  });

  it('clamps reverse distance to zero and is idle at rest', () => {
    const result = simInputFromRide({ ...rideArgs, prevDistM: 103, nextDistM: 100, speedMps: 0 });
    expect(result.distanceM).toBe(0);
    expect(result.activity).toBe('idle');
  });

  it('is riding when speed is positive even if distance did not increase', () => {
    const result = simInputFromRide({ ...rideArgs, nextDistM: rideArgs.prevDistM, speedMps: 2 });
    expect(result.distanceM).toBe(0);
    expect(result.activity).toBe('riding');
  });

  it.each([
    { realDtS: -0.01, speedMps: 1 },
    { realDtS: Number.NaN, speedMps: 1 },
    { realDtS: 1, speedMps: -0.01 },
    { realDtS: 1, speedMps: Number.POSITIVE_INFINITY },
  ])('rejects invalid time or speed %#', ({ realDtS, speedMps }) => {
    expect(() => simInputFromRide({ ...rideArgs, realDtS, speedMps })).toThrow(RangeError);
  });
});
