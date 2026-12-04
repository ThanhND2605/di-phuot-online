import { z } from 'zod';

const itemSchema = z
  .object({
    id: z.string().min(1),
    priceVnd: z.number().int().nonnegative(),
    volumeL: z.number().positive(),
    weightKg: z.number().positive(),
    maxCount: z.number().int().positive(),
    consumable: z.boolean(),
  })
  .strict();

export const itemsSchema = z.array(itemSchema);
