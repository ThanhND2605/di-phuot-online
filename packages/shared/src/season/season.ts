import { z } from 'zod';

export const SEASON_IDS = [
  'hoa-dao',
  'nuoc-do',
  'he-lua-xanh',
  'lua-chin',
  'tam-giac-mach',
  'hoa-cai',
] as const;
export const SeasonIdSchema = z.enum(SEASON_IDS);
export type SeasonId = z.infer<typeof SeasonIdSchema>;

const hexSchema = z.string().regex(/^#[0-9a-f]{6}$/i);
export const SeasonParamsSchema = z
  .object({
    id: SeasonIdSchema,
    months: z.array(z.number().int().min(1).max(12)).min(1),
    rainChance: z.number().min(0).max(1),
    fogMul: z.number().min(1).max(3),
    coldStaminaMul: z.number().min(1).max(2),
    lodgingPriceMul: z.number().min(1).max(3),
    mealPriceMul: z.number().min(1).max(3),
    palette: z
      .object({
        ground: hexSchema,
        terraceLow: hexSchema,
        terraceHigh: hexSchema,
        treeCanopy: hexSchema,
        blossom: hexSchema.optional(),
      })
      .strict(),
    terraceWater: z.boolean(),
    flowerField: z
      .object({
        colors: z.array(hexSchema).min(1).max(3),
        coverage: z.number().gt(0).max(1),
      })
      .strict()
      .optional(),
  })
  .strict();
export type SeasonParams = z.infer<typeof SeasonParamsSchema>;

// Chỉ khai báo hợp đồng để test chấp nhận dẫn dắt phần triển khai S1.
export function seasonForMonth(month: number): SeasonId {
  void month;
  throw new Error('not implemented');
}

export function parseSeasons(data: unknown): readonly SeasonParams[] {
  void data;
  throw new Error('not implemented');
}
