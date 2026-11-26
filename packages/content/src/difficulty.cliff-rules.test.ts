import { describe, expect, it } from 'vitest';
import { cliffRules } from './index.ts';
import { validateCliffRule } from './difficulty.ts';

describe('cliff rules', () => {
  it('defines rescue costs and the relaxed barrier for all difficulties', () => {
    expect(cliffRules).toEqual({
      relaxed: { mode: 'barrier', rescueMinutes: 0, rescuePriceVnd: 0 },
      phuot: { mode: 'fall', rescueMinutes: 150, rescuePriceVnd: 400_000 },
      real: { mode: 'fall', rescueMinutes: 240, rescuePriceVnd: 900_000 },
    });
    expect(cliffRules.relaxed.mode).toBe('barrier');
    expect(cliffRules.real.rescueMinutes).toBeGreaterThan(cliffRules.phuot.rescueMinutes);
    expect(cliffRules.real.rescuePriceVnd).toBeGreaterThan(cliffRules.phuot.rescuePriceVnd);
  });

  it.each([
    { mode: 'unknown' },
    { rescueMinutes: -1 },
    { rescueMinutes: NaN },
    { rescueMinutes: Infinity },
    { rescueMinutes: -Infinity },
    { rescuePriceVnd: -1 },
    { rescuePriceVnd: 0.5 },
    { rescuePriceVnd: NaN },
    { rescuePriceVnd: Infinity },
    { rescuePriceVnd: -Infinity },
  ])('rejects invalid rules with RangeError: %o', (invalid) => {
    expect(() =>
      validateCliffRule({ mode: 'fall', rescueMinutes: 150, rescuePriceVnd: 400_000, ...invalid }),
    ).toThrow(RangeError);
  });

  it('accepts zero cost and fractional finite minutes', () => {
    const rule = { mode: 'fall', rescueMinutes: 0.5, rescuePriceVnd: 0 };
    expect(validateCliffRule(rule)).toEqual(rule);
  });
});
