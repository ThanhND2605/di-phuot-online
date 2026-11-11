import type { FaultId, MealItem } from '@phuot/shared';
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
          priceVnd: 50_000,
          satiety: 35,
          hydration: 10,
          stamina: 5,
        },
        {
          id: 'thang-co',
          specialty: true,
          priceVnd: 80_000,
          satiety: 40,
          hydration: 15,
          stamina: 10,
        },
        {
          id: 'chao-au-tau',
          specialty: true,
          priceVnd: 40_000,
          satiety: 25,
          hydration: 20,
          stamina: 10,
        },
        { id: 'tra', specialty: false, priceVnd: 15_000, satiety: 0, hydration: 35, stamina: 0 },
      ],
      lodgingPerNightVnd: 250_000,
      wakeMinuteOfDay: 360,
      repairPriceVnd: expectedRepairPrices,
      rescueFuelVnd: 200_000,
      scenicRestMinutes: 30,
    });
  });

  it('keeps meal values compatible with MealItem after removing the i18n id', () => {
    const meals: MealItem[] = economy.meals.map((meal) => ({
      specialty: meal.specialty,
      priceVnd: meal.priceVnd,
      satiety: meal.satiety,
      hydration: meal.hydration,
      stamina: meal.stamina,
    }));
    expect(meals).toHaveLength(4);
    expect(meals.filter((meal) => meal.specialty)).toHaveLength(2);
  });

  it.each([-1, 1.5])('rejects invalid prices such as %s', (price) => {
    expect(() => economySchema.parse({ ...economy, fuelPricePerL: price })).toThrow(Error);
  });
});
