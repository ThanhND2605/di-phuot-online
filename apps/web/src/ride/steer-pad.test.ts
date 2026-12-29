import { describe, expect, it } from 'vitest';
import { steerPadValue } from './steer-pad';

describe('steerPadValue', () => {
  it('is straight in the middle and grows evenly to both sides', () => {
    expect(steerPadValue(120, 120, 50)).toBe(0);
    expect(steerPadValue(145, 120, 50)).toBeCloseTo(0.5, 10);
    expect(steerPadValue(95, 120, 50)).toBeCloseTo(-0.5, 10);
  });

  it('stops at full lock when the thumb slides off the pad', () => {
    expect(steerPadValue(170, 120, 50)).toBe(1);
    expect(steerPadValue(800, 120, 50)).toBe(1);
    expect(steerPadValue(-40, 120, 50)).toBe(-1);
  });

  it.each([0, -10, Number.NaN])('steers straight on a pad with %s px of travel', (travel) => {
    expect(steerPadValue(170, 120, travel)).toBe(0);
  });
});
