import { z } from 'zod';
import { SEASON_IDS } from '../season/season.ts';
import { RIDE_ROAD_HALF_WIDTH_M } from '../terrain/ground-sampler.ts';
import { LIFE_ROAD_CLEAR_M, MAX_STROLL_M } from './limits.ts';

export const LIFE_KINDS = [
  'walker',
  'child',
  'farmer',
  'sitter',
  'buffalo',
  'goat',
  'pig',
  'dog',
  'chicken',
] as const;
export const VEHICLE_KINDS = ['motorbike', 'truck', 'coach'] as const;
export type LifeKind = (typeof LIFE_KINDS)[number];
export type VehicleKind = (typeof VEHICLE_KINDS)[number];

const DAY_MIN = 1440;
const unit = z.number().min(0).max(1);

const LifeProfileSchema = z
  .object({
    kind: z.enum(LIFE_KINDS),
    group: z.enum(['person', 'animal']),
    // Footprint of the whole group, so spacing rules never depend on the drawn count.
    radiusM: z.number().positive().max(3),
    count: z
      .object({ min: z.number().int().min(1), max: z.number().int().max(8) })
      .strict()
      .refine((range) => range.max >= range.min, 'count.max must not be below count.min'),
    lateral: z
      .object({ minM: z.number().finite(), maxM: z.number().max(12) })
      .strict()
      .refine((range) => range.maxM >= range.minM, 'lateral.maxM must not be below lateral.minM'),
    strollM: z.number().min(0).max(MAX_STROLL_M),
    place: z.object({ village: unit, country: unit }).strict(),
    // toMin may pass midnight; a window of a whole day never fades.
    hours: z
      .object({
        fromMin: z.number().min(0).max(DAY_MIN),
        toMin: z
          .number()
          .min(0)
          .max(2 * DAY_MIN),
      })
      .strict()
      .refine(
        (range) => range.toMin > range.fromMin && range.toMin - range.fromMin <= DAY_MIN,
        'hours must cover between 0 and 24 h',
      ),
    rainMul: unit,
    seasonMul: z.partialRecord(z.enum(SEASON_IDS), z.number().min(0).max(5)),
  })
  .strict()
  .refine((profile) => profile.lateral.minM - profile.radiusM >= LIFE_ROAD_CLEAR_M, {
    path: ['lateral', 'minM'],
    message: 'The body must stay clear of the asphalt',
  });

const VehicleProfileSchema = z
  .object({
    kind: z.enum(VEHICLE_KINDS),
    halfWidthM: z.number().positive(),
    halfLengthM: z.number().positive().max(8),
    laneOffsetM: z.number().positive(),
    cruiseMps: z.number().positive().max(30),
    weight: z.number().positive().finite(),
  })
  .strict()
  .refine(
    (vehicle) =>
      vehicle.laneOffsetM - vehicle.halfWidthM > 0 &&
      vehicle.laneOffsetM + vehicle.halfWidthM <= RIDE_ROAD_HALF_WIDTH_M,
    { path: ['halfWidthM'], message: 'The vehicle must fit inside its own lane' },
  );

const LifeMarketSchema = z
  .object({
    zoneId: z.string().min(1),
    everyDays: z.number().int().min(1),
    firstDay: z.number().int().min(0),
  })
  .strict();

const exactlyOnce = (found: readonly string[], wanted: readonly string[]): boolean =>
  found.length === wanted.length && wanted.every((kind) => found.includes(kind));

export const LifeRulesSchema = z
  .object({
    profiles: z.array(LifeProfileSchema).refine(
      (list) =>
        exactlyOnce(
          list.map((p) => p.kind),
          LIFE_KINDS,
        ),
      'Every life kind must appear exactly once',
    ),
    vehicles: z.array(VehicleProfileSchema).refine(
      (list) =>
        exactlyOnce(
          list.map((v) => v.kind),
          VEHICLE_KINDS,
        ),
      'Every vehicle kind must appear exactly once',
    ),
    markets: z
      .array(LifeMarketSchema)
      .refine(
        (list) => new Set(list.map((market) => market.zoneId)).size === list.length,
        'A zone can hold only one market',
      ),
  })
  .strict();

export type LifeProfile = z.infer<typeof LifeProfileSchema>;
export type VehicleProfile = z.infer<typeof VehicleProfileSchema>;
export type LifeMarket = z.infer<typeof LifeMarketSchema>;
export type LifeRules = z.infer<typeof LifeRulesSchema>;

export function parseLifeRules(raw: unknown): LifeRules {
  return LifeRulesSchema.parse(raw);
}
