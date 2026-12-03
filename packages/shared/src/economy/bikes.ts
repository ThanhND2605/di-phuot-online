import { z } from 'zod';

const paramsSchema = z
  .object({
    maxSpeedMps: z.number().positive(),
    accelMps2: z.number().positive(),
    brakeDecelMps2: z.number().positive(),
    dragDecelMps2: z.number().positive(),
    gradeSpeedFactor: z.number().positive(),
    steerRateMps: z.number().positive(),
    maxLeanRad: z.number().positive(),
    leanRatePerS: z.number().positive(),
  })
  .strict();

const bikeSchema = z
  .object({
    id: z.string().min(1),
    rentalVnd: z.number().int().nonnegative(),
    params: paramsSchema,
    fuelMul: z.number().positive(),
    wearMul: z.number().positive(),
  })
  .strict();

export const bikesSchema = z.array(bikeSchema);
