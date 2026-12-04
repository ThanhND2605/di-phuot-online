import type { BikeOption } from '@phuot/shared';
import { bikesSchema } from '@phuot/shared';

import { defaultMotorbike } from './motorbike.ts';

export { bikesSchema };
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
