import type { BikeOption } from '@phuot/shared';
import { z } from '../../shared/node_modules/zod';

import { defaultMotorbike } from './motorbike.ts';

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
export type BikeContent = BikeOption;

export const bikes = bikesSchema.parse([
  {
    id: 'wave',
    rentalVnd: 300_000,
    params: { ...defaultMotorbike },
    fuelMul: 1,
    wearMul: 1,
  },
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
] satisfies BikeOption[]) as BikeOption[];
