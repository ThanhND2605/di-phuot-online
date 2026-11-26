import { describe, expect, it } from 'vitest';

import { laneAssist } from './index.ts';

describe('lane assist', () => {
  it('8. only relaxed assists; Phượt and Thật require manual steering', () => {
    expect(laneAssist).toEqual({ relaxed: 1, phuot: 0, real: 0 });
    for (const value of Object.values(laneAssist)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
    expect(laneAssist.relaxed).toBeGreaterThan(laneAssist.phuot);
    expect(laneAssist.phuot).toBe(laneAssist.real);
  });
});
