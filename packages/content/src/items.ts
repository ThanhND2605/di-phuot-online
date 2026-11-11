import type { ItemDef } from '@phuot/shared';
import { z } from '../../shared/node_modules/zod';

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
export type ItemContent = ItemDef;

export const items = itemsSchema.parse([
  { id: 'raincoat', priceVnd: 60_000, volumeL: 2, weightKg: 0.5, maxCount: 1, consumable: false },
  { id: 'patch-kit', priceVnd: 80_000, volumeL: 1, weightKg: 0.6, maxCount: 3, consumable: true },
  { id: 'tool-kit', priceVnd: 150_000, volumeL: 2, weightKg: 1.5, maxCount: 2, consumable: true },
  { id: 'fuel-can', priceVnd: 45_000, volumeL: 1.5, weightKg: 1.2, maxCount: 3, consumable: true },
  { id: 'water', priceVnd: 15_000, volumeL: 1.5, weightKg: 1.6, maxCount: 4, consumable: true },
  { id: 'dry-food', priceVnd: 30_000, volumeL: 1, weightKg: 0.4, maxCount: 5, consumable: true },
  {
    id: 'warm-jacket',
    priceVnd: 250_000,
    volumeL: 6,
    weightKg: 1.2,
    maxCount: 1,
    consumable: false,
  },
  { id: 'first-aid', priceVnd: 70_000, volumeL: 1, weightKg: 0.3, maxCount: 2, consumable: true },
  {
    id: 'power-bank',
    priceVnd: 200_000,
    volumeL: 0.5,
    weightKg: 0.4,
    maxCount: 1,
    consumable: false,
  },
  { id: 'camera', priceVnd: 0, volumeL: 1, weightKg: 0.8, maxCount: 1, consumable: false },
] satisfies ItemDef[]) as ItemDef[];

export const packLimits = { volumeL: 40, weightKg: 15 } as const;
