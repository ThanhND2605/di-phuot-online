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

export function seasonForMonth(month: number): SeasonId {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError(`Invalid month: ${month}`);
  }
  if (month <= 3) return 'hoa-dao';
  if (month <= 6) return 'nuoc-do';
  if (month <= 8) return 'he-lua-xanh';
  if (month === 9) return 'lua-chin';
  if (month <= 11) return 'tam-giac-mach';
  return 'hoa-cai';
}

export function parseSeasons(data: unknown): readonly SeasonParams[] {
  const seasons = SeasonParamsSchema.array().parse(data);
  if (seasons.length !== SEASON_IDS.length) {
    throw new Error(`Expected exactly ${SEASON_IDS.length} seasons`);
  }

  const ids = new Set<SeasonId>();
  for (const season of seasons) {
    if (ids.has(season.id)) throw new Error(`duplicate id: ${season.id}`);
    ids.add(season.id);
  }

  const monthOwners = new Map<number, SeasonId>();
  for (const season of seasons) {
    for (const month of season.months) {
      if (monthOwners.has(month)) throw new Error(`month ${month} is assigned more than once`);
      monthOwners.set(month, season.id);
    }
  }
  for (let month = 1; month <= 12; month += 1) {
    if (!monthOwners.has(month)) throw new Error(`month ${month} is missing`);
    if (monthOwners.get(month) !== seasonForMonth(month)) {
      throw new Error(`month ${month} season mismatch`);
    }
  }
  return seasons;
}
