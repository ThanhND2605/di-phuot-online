import { stepRide, type RideContext, type RideState } from '@phuot/shared';
import { describe, expect, it } from 'vitest';

import { defaultMotorbike } from './index.ts';

describe('defaultMotorbike', () => {
  it('has finite positive tuning values and a conservative lean limit', () => {
    for (const value of Object.values(defaultMotorbike)) {
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThan(0);
    }
    expect(defaultMotorbike.maxLeanRad).toBeLessThan(Math.PI / 4);
  });

  it('reaches at least 95% of cruising speed after 60 seconds on level ground', () => {
    const context: RideContext = {
      dtS: 1 / 60,
      grade: 0,
      curvaturePerM: 0,
      routeLengthM: 100_000,
      roadHalfWidthM: 3,
      params: defaultMotorbike,
    };
    let state: RideState = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
    for (let frame = 0; frame < 60 * 60; frame += 1) {
      state = stepRide(state, { throttle: 1, brake: 0, steer: 0 }, context);
    }
    expect(state.speedMps).toBeGreaterThanOrEqual(defaultMotorbike.maxSpeedMps * 0.95);
    expect(state.speedMps).toBeLessThanOrEqual(defaultMotorbike.maxSpeedMps);
    expect(state.distM).toBeGreaterThan(0);
  });
});
