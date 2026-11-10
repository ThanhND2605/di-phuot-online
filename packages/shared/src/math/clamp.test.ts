import { describe, expect, it } from 'vitest';

import { clamp } from './clamp.ts';

describe('clamp', () => {
  it('returns a value inside the range', () => {
    expect(clamp(5, 0, 10)).toBe(5);
  });

  it('returns min for a value below the range', () => {
    expect(clamp(-1, 0, 10)).toBe(0);
  });

  it('returns max for a value above the range', () => {
    expect(clamp(11, 0, 10)).toBe(10);
  });

  it('keeps values at either boundary', () => {
    expect(clamp(0, 0, 10)).toBe(0);
    expect(clamp(10, 0, 10)).toBe(10);
  });

  it('returns the bound when min equals max', () => {
    expect(clamp(5, 3, 3)).toBe(3);
  });

  it('rejects a range with min above max', () => {
    expect(() => clamp(5, 10, 0)).toThrow(RangeError);
  });

  it('rejects NaN in any argument', () => {
    expect(() => clamp(NaN, 0, 10)).toThrow(RangeError);
    expect(() => clamp(5, NaN, 10)).toThrow(RangeError);
    expect(() => clamp(5, 0, NaN)).toThrow(RangeError);
  });
});
