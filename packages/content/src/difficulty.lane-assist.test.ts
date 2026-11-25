import { describe, expect, it } from 'vitest';

import { laneAssist } from './index.ts';

describe('lane assist', () => {
  it('weakens from relaxed to real and stays within 0..1', () => {
    expect(laneAssist).toEqual({ relaxed: 1, phuot: 0.7, real: 0.35 });
    expect(laneAssist.relaxed).toBeGreaterThan(laneAssist.phuot);
    expect(laneAssist.phuot).toBeGreaterThan(laneAssist.real);
  });
});
