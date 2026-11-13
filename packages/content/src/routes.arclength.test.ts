import type { RoutePointLike } from '@phuot/shared';
import { describe, expect, it } from 'vitest';

import haGiangJson from '../routes/ha-giang.json';
import { haGiangRoute } from './routes.ts';

function measure(points: readonly RoutePointLike[]) {
  let minRatio = Infinity;
  let maxRatio = -Infinity;
  let minSegmentM = Infinity;
  let geometricLengthM = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (!a || !b) throw new Error(`Missing route point ${i}`);
    const lengthM = Math.hypot(b.x - a.x, b.y - a.y);
    const deltaDistM = b.distM - a.distM;
    expect(deltaDistM).toBeGreaterThan(0);
    expect(Number.isFinite(lengthM)).toBe(true);
    minRatio = Math.min(minRatio, lengthM / deltaDistM);
    maxRatio = Math.max(maxRatio, lengthM / deltaDistM);
    minSegmentM = Math.min(minSegmentM, lengthM);
    geometricLengthM += lengthM;
  }
  return { minRatio, maxRatio, minSegmentM, geometricLengthM };
}

const measurements = {
  original: measure(haGiangJson.points),
  smoothed: measure(haGiangRoute.points),
};
const diagnostic = JSON.stringify(measurements);

describe('Ha Giang arc-length acceptance', () => {
  it('keeps every smoothed chord length / delta distM in [0.95, 1.3]', () => {
    expect.soft(measurements.smoothed.minRatio, diagnostic).toBeGreaterThanOrEqual(0.95);
    expect.soft(measurements.smoothed.maxRatio, diagnostic).toBeLessThanOrEqual(1.3);
  });

  it('keeps total smoothed geometric length within 0.5 percent of the original route lengthM', () => {
    expect(haGiangRoute.lengthM).toBe(haGiangJson.lengthM);
    const relativeError =
      Math.abs(measurements.smoothed.geometricLengthM - haGiangRoute.lengthM) /
      haGiangRoute.lengthM;
    expect(relativeError, diagnostic).toBeLessThanOrEqual(0.005);
  });

  it('has no smoothed segment shorter than 0.05 metres', () => {
    expect(measurements.smoothed.minSegmentM, diagnostic).toBeGreaterThanOrEqual(0.05);
  });
});
