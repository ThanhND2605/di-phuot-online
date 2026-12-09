import { z } from 'zod';

// Shared schemas let content validate values without depending directly on Zod.
const priceVnd = z.number().int().positive();
export const PRICE_STEP_VND = 5_000;
const steppedPriceVnd = priceVnd.multipleOf(PRICE_STEP_VND);
// Tại sao: kiểm tra thứ tự để khoảng có ít nhất một giá trên lưới 5.000đ.
export const priceRangeVndSchema = z
  .tuple([steppedPriceVnd, steppedPriceVnd])
  .refine(([min, max]) => min <= max, { message: 'minVnd must not exceed maxVnd' });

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
    priceRangeVnd: priceRangeVndSchema,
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
    lodgingRangeVnd: priceRangeVndSchema,
    wakeMinuteOfDay: z.number().int().min(0).max(1439),
    repairPriceVnd: z.record(
      z.enum(['flatTyre', 'brakeFade', 'brokenChain', 'overheat']),
      priceVnd,
    ),
    rescueFuelVnd: priceVnd,
    scenicRestMinutes: z.number().int().positive(),
  })
  .strict();
