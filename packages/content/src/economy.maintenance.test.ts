import { describe, expect, it } from 'vitest';

import { maintenanceVnd, maintenanceVndSchema } from './economy.ts';

describe('maintenance prices', () => {
  it('matches the documented maintenance prices', () => {
    expect(maintenanceVnd).toEqual({ tyre: 80_000, brake: 60_000, chain: 70_000, oil: 100_000 });
  });

  it('has nonnegative integer prices', () => {
    for (const price of Object.values(maintenanceVnd)) {
      expect(Number.isInteger(price)).toBe(true);
      expect(price).toBeGreaterThanOrEqual(0);
    }
  });

  it('rejects negative and fractional prices', () => {
    expect(maintenanceVndSchema.safeParse({ ...maintenanceVnd, tyre: -1 }).success).toBe(false);
    expect(maintenanceVndSchema.safeParse({ ...maintenanceVnd, tyre: 1.5 }).success).toBe(false);
  });
});
