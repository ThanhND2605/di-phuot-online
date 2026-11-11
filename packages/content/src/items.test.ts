import { describe, expect, it } from 'vitest';

import { items, itemsSchema, packLimits } from './items.ts';

describe('items', () => {
  it('matches the documented backpack data and limits', () => {
    expect(items).toEqual([
      {
        id: 'raincoat',
        priceVnd: 60_000,
        volumeL: 2,
        weightKg: 0.5,
        maxCount: 1,
        consumable: false,
      },
      {
        id: 'patch-kit',
        priceVnd: 80_000,
        volumeL: 1,
        weightKg: 0.6,
        maxCount: 3,
        consumable: true,
      },
      {
        id: 'tool-kit',
        priceVnd: 150_000,
        volumeL: 2,
        weightKg: 1.5,
        maxCount: 2,
        consumable: true,
      },
      {
        id: 'fuel-can',
        priceVnd: 45_000,
        volumeL: 1.5,
        weightKg: 1.2,
        maxCount: 3,
        consumable: true,
      },
      { id: 'water', priceVnd: 15_000, volumeL: 1.5, weightKg: 1.6, maxCount: 4, consumable: true },
      {
        id: 'dry-food',
        priceVnd: 30_000,
        volumeL: 1,
        weightKg: 0.4,
        maxCount: 5,
        consumable: true,
      },
      {
        id: 'warm-jacket',
        priceVnd: 250_000,
        volumeL: 6,
        weightKg: 1.2,
        maxCount: 1,
        consumable: false,
      },
      {
        id: 'first-aid',
        priceVnd: 70_000,
        volumeL: 1,
        weightKg: 0.3,
        maxCount: 2,
        consumable: true,
      },
      {
        id: 'power-bank',
        priceVnd: 200_000,
        volumeL: 0.5,
        weightKg: 0.4,
        maxCount: 1,
        consumable: false,
      },
      { id: 'camera', priceVnd: 0, volumeL: 1, weightKg: 0.8, maxCount: 1, consumable: false },
    ]);
    expect(packLimits).toEqual({ volumeL: 40, weightKg: 15 });
  });

  it('has unique ids and nonnegative integer prices', () => {
    expect(new Set(items.map(({ id }) => id)).size).toBe(items.length);
    for (const item of items) {
      expect(Number.isInteger(item.priceVnd)).toBe(true);
      expect(item.priceVnd).toBeGreaterThanOrEqual(0);
    }
  });

  it('rejects negative and fractional prices', () => {
    expect(itemsSchema.safeParse([{ ...items[0], priceVnd: -1 }]).success).toBe(false);
    expect(itemsSchema.safeParse([{ ...items[0], priceVnd: 1.5 }]).success).toBe(false);
  });
});
