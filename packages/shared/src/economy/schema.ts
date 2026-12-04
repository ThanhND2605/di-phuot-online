import { z } from 'zod';

// Shared schemas let content validate values without depending directly on Zod.
const priceVnd = z.number().int().positive();

export const maintenanceVndSchema = z
  .object({
    tyre: z.number().int().nonnegative(),
    brake: z.number().int().nonnegative(),
    chain: z.number().int().nonnegative(),
    oil: z.number().int().nonnegative(),
  })
  .strict();

const mealSchema = z
  .object({
    id: z.string().min(1),
    specialty: z.boolean(),
    priceVnd,
    satiety: z.number().nonnegative(),
    hydration: z.number().nonnegative(),
    stamina: z.number().nonnegative(),
  })
  .strict();

export const economySchema = z
  .object({
    nhoQueBoatVnd: priceVnd,
    fuelPricePerL: priceVnd,
    meals: z.array(mealSchema),
    lodgingPerNightVnd: priceVnd,
    wakeMinuteOfDay: z.number().int().min(0).max(1439),
    repairPriceVnd: z.record(
      z.enum(['flatTyre', 'brakeFade', 'brokenChain', 'overheat']),
      priceVnd,
    ),
    rescueFuelVnd: priceVnd,
    scenicRestMinutes: z.number().int().positive(),
  })
  .strict();
