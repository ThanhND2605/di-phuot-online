import { describe, expect, it } from 'vitest';

import { bikes, bikesSchema } from './bikes.ts';
import { defaultMotorbike } from './motorbike.ts';

describe('bikes', () => {
  it('matches the documented rental bikes and default tuning', () => {
    expect(bikes).toEqual([
      { id: 'wave', rentalVnd: 300_000, params: { ...defaultMotorbike }, fuelMul: 1, wearMul: 1 },
      {
        id: 'exciter',
        rentalVnd: 500_000,
        params: { ...defaultMotorbike, maxSpeedMps: 22.2, accelMps2: 2.2 },
        fuelMul: 1.25,
        wearMul: 1,
      },
      {
        id: 'xr150',
        rentalVnd: 900_000,
        params: { ...defaultMotorbike, maxSpeedMps: 19.4, accelMps2: 1.9, gradeSpeedFactor: 2 },
        fuelMul: 1.35,
        wearMul: 0.7,
      },
    ]);
    expect(defaultMotorbike).toEqual({
      maxSpeedMps: 16.7,
      accelMps2: 1.5,
      brakeDecelMps2: 5,
      dragDecelMps2: 0.3,
      gradeSpeedFactor: 3,
      steerRateMps: 1.5,
      maxLeanRad: 0.5,
      leanRatePerS: 1,
    });
  });

  it('has unique ids, valid rental prices, and an advantage for each more expensive bike', () => {
    expect(new Set(bikes.map(({ id }) => id)).size).toBe(bikes.length);
    for (const bike of bikes) {
      expect(Number.isInteger(bike.rentalVnd)).toBe(true);
      expect(bike.rentalVnd).toBeGreaterThanOrEqual(0);
    }
    for (let index = 1; index < bikes.length; index += 1) {
      const cheaper = bikes[index - 1];
      const pricier = bikes[index];
      if (cheaper === undefined || pricier === undefined) {
        throw new Error('Expected bike at each documented index');
      }
      expect(pricier.rentalVnd).toBeGreaterThan(cheaper.rentalVnd);
      expect(
        pricier.params.maxSpeedMps > cheaper.params.maxSpeedMps ||
          pricier.wearMul < cheaper.wearMul,
      ).toBe(true);
    }
  });

  it('rejects invalid rental prices', () => {
    expect(bikesSchema.safeParse([{ ...bikes[0], rentalVnd: -1 }]).success).toBe(false);
    expect(bikesSchema.safeParse([{ ...bikes[0], rentalVnd: 1.5 }]).success).toBe(false);
  });
});
