import { z } from 'zod';
import type { ItemId } from '../prep/types.ts';
import { SeasonIdSchema } from '../season/season.ts';
import type { FaultId } from '../sim/types.ts';

const ItemIdSchema = z.enum([
  'raincoat',
  'patch-kit',
  'tool-kit',
  'fuel-can',
  'water',
  'dry-food',
  'warm-jacket',
  'first-aid',
  'power-bank',
  'camera',
]) satisfies z.ZodType<ItemId>;
const FaultIdSchema = z.enum([
  'flatTyre',
  'brakeFade',
  'brokenChain',
  'overheat',
]) satisfies z.ZodType<FaultId>;
const finite = z.number().finite();
const id = z.string().min(1);

const TriggerSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('random') }).strict(),
  z.object({ kind: z.literal('fault'), fault: FaultIdSchema }).strict(),
  z.object({ kind: z.literal('rainStart') }).strict(),
  z.object({ kind: z.literal('fogZone') }).strict(),
]);
const EffectSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('money'), delta: finite }).strict(),
  z.object({ type: z.enum(['stamina', 'satiety', 'hydration']), delta: finite }).strict(),
  z.object({ type: z.literal('fuel'), delta: finite }).strict(),
  z
    .object({
      type: z.literal('wait'),
      minutes: finite.nonnegative(),
      activity: z.enum(['resting', 'idle']),
    })
    .strict(),
  z.object({ type: z.literal('consumeItem'), item: ItemIdSchema }).strict(),
  z.object({ type: z.literal('gainItem'), item: ItemIdSchema }).strict(),
  z.object({ type: z.literal('repair'), fault: FaultIdSchema }).strict(),
]);
const ChoiceSchema = z
  .object({
    id,
    requires: z.array(ItemIdSchema).optional(),
    effects: z.array(EffectSchema),
  })
  .strict();
const EventDefSchema = z
  .object({
    id,
    trigger: TriggerSchema,
    weight: finite.nonnegative(),
    maxPerTrip: finite.int().nonnegative(),
    seasons: z
      .array(SeasonIdSchema)
      .min(1)
      // tại sao: mùa lặp là lỗi dữ liệu, không nên tự xoá để che lỗi nội dung.
      .refine((seasons) => new Set(seasons).size === seasons.length, {
        message: 'Season IDs must be unique within an event',
      })
      .optional(),
    // Waits beside the road for riders who stop, instead of popping up on the way.
    roadside: z.literal(true).optional(),
    choices: z.array(ChoiceSchema).min(2).max(4),
  })
  .strict()
  .superRefine((event, ctx) => {
    const ids = new Set<string>();
    for (const [i, choice] of event.choices.entries()) {
      if (ids.has(choice.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['choices', i, 'id'],
          message: 'Choice IDs must be unique within an event',
        });
      }
      ids.add(choice.id);
    }
    if (
      !event.choices.some(
        (choice) =>
          (choice.requires?.length ?? 0) === 0 &&
          !choice.effects.some((effect) => effect.type === 'money' && effect.delta < 0),
      )
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['choices'],
        message: 'An event needs a choice requiring no items and no money payment',
      });
    }
    // Riding past is the same as declining, so there has to be a way to decline for nothing.
    const canPass = event.choices.some(
      ({ requires, effects }) => (requires?.length ?? 0) === 0 && effects.length === 0,
    );
    if (event.roadside && (event.trigger.kind !== 'random' || !canPass)) {
      ctx.addIssue({
        code: 'custom',
        path: ['roadside'],
        message: 'A roadside event needs a random trigger and a choice without effects or items',
      });
    }
  });

export const EventDefsSchema = z.array(EventDefSchema).superRefine((events, ctx) => {
  const ids = new Set<string>();
  for (const [i, event] of events.entries()) {
    if (ids.has(event.id)) {
      ctx.addIssue({ code: 'custom', path: [i, 'id'], message: 'Event IDs must be unique' });
    }
    ids.add(event.id);
  }
});

export type Trigger = z.infer<typeof TriggerSchema>;
export type Effect = z.infer<typeof EffectSchema>;
export type Choice = z.infer<typeof ChoiceSchema>;
export type EventDef = z.infer<typeof EventDefSchema>;
export interface Weather {
  raining: boolean;
  fog: boolean;
}
export interface EventState {
  rngSeed: number;
  lastEventM: number;
  counts: Record<string, number>;
  fogSeen: boolean;
}

export function parseEventDefs(input: unknown): EventDef[] {
  return EventDefsSchema.parse(input);
}

// Open-Meteo includes metadata beyond hourly; allow it while validating the used fields.
export const ForecastSchema = z
  .object({
    hourly: z.object({
      time: z.array(z.string()),
      precipitation: z.array(finite.nonnegative()),
      weather_code: z.array(finite.int().nonnegative()),
    }),
  })
  .superRefine(({ hourly }, ctx) => {
    for (const field of ['precipitation', 'weather_code'] as const) {
      if (hourly[field].length !== hourly.time.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['hourly', field],
          message: 'Hourly arrays must have equal lengths',
        });
      }
    }
  });
export type Forecast = z.infer<typeof ForecastSchema>;
export function parseForecast(input: unknown): Forecast {
  return ForecastSchema.parse(input);
}
