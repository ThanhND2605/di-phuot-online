import { priceRangeVndSchema, stopPrices, type FaultId, type MealItem } from '@phuot/shared';
import { describe, expect, it } from 'vitest';

import { economy, economySchema } from './economy.ts';

const expectedRepairPrices: Record<FaultId, number> = {
  flatTyre: 50_000,
  brakeFade: 120_000,
  brokenChain: 150_000,
  overheat: 100_000,
};

describe('economy', () => {
  it('matches the documented prices, meals, and rest settings', () => {
    expect(economy).toEqual({
      fuelPricePerL: 25_000,
      meals: [
        {
          id: 'com-pho',
          specialty: false,
          priceRangeVnd: [40_000, 60_000],
          satiety: 35,
          hydration: 10,
          stamina: 5,
        },
        {
          id: 'thang-co',
          specialty: true,
          priceRangeVnd: [65_000, 95_000],
          satiety: 40,
          hydration: 15,
          stamina: 10,
        },
        {
          id: 'chao-au-tau',
          specialty: true,
          priceRangeVnd: [30_000, 50_000],
          satiety: 25,
          hydration: 20,
          stamina: 10,
        },
        {
          id: 'tra',
          specialty: false,
          priceRangeVnd: [10_000, 20_000],
          satiety: 0,
          hydration: 35,
          stamina: 0,
        },
      ],
      lodgingRangeVnd: [200_000, 300_000],
      wakeMinuteOfDay: 360,
      repairPriceVnd: expectedRepairPrices,
      rescueFuelVnd: 200_000,
      scenicRestMinutes: 30,
    });
  });

  it('keeps meal values compatible with MealItem after removing the i18n id', () => {
    // Parse at the boundary so this acceptance test compiles before content migrates.
    const prices = stopPrices(
      {
        ...economy,
        meals: economy.meals.map((meal) => ({
          ...meal,
          priceRangeVnd: priceRangeVndSchema.parse(Reflect.get(meal, 'priceRangeVnd')),
        })),
        lodgingRangeVnd: priceRangeVndSchema.parse(Reflect.get(economy, 'lodgingRangeVnd')),
      },
      { mealPriceMul: 1, lodgingPriceMul: 1 },
      { seed: 7, stopId: 'food', day: 0 },
    );
    const meals: MealItem[] = prices.meals.map((meal) => ({
      specialty: meal.specialty,
      priceVnd: meal.priceVnd,
      satiety: meal.satiety,
      hydration: meal.hydration,
      stamina: meal.stamina,
    }));
    expect(meals).toHaveLength(4);
    expect(meals.filter((meal) => meal.specialty)).toHaveLength(2);
  });

  it('has valid price ranges containing every former fixed price', () => {
    const oldPrices: Record<string, number> = {
      'com-pho': 50_000,
      'thang-co': 80_000,
      'chao-au-tau': 40_000,
      tra: 15_000,
    };
    for (const meal of economy.meals) {
      const oldPrice = oldPrices[meal.id];
      if (oldPrice === undefined) throw new Error(`Missing former price: ${meal.id}`);
      const [min, max] = priceRangeVndSchema.parse(Reflect.get(meal, 'priceRangeVnd'));
      expect(oldPrice).toBeGreaterThanOrEqual(min);
      expect(oldPrice).toBeLessThanOrEqual(max);
    }
    const [min, max] = priceRangeVndSchema.parse(Reflect.get(economy, 'lodgingRangeVnd'));
    expect(250_000).toBeGreaterThanOrEqual(min);
    expect(250_000).toBeLessThanOrEqual(max);
  });

  it.each([-1, 1.5])('rejects invalid prices such as %s', (price) => {
    expect(() => economySchema.parse({ ...economy, fuelPricePerL: price })).toThrow(Error);
  });
});
