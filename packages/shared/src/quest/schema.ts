import { z } from 'zod';
import { SeasonIdSchema } from '../season/season.ts';
import { questRackLimits } from './logic.ts';
import type { Quest } from './types.ts';

const MIN_REWARD_VND = 50_000;
const MAX_REWARD_VND = 200_000;
const REWARD_STEP_VND = 1_000;
const MINUTES_PER_DAY = 1_440;
// Người đi một mình luôn phải chở được, nên dữ liệu dùng chung giới hạn với luật nhận.
const SOLO_RACK = questRackLimits(1);
const LOAD_EPSILON = 1e-9; // Chấp nhận tổng đúng biên dù phép cộng thập phân có sai số.
const SlugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const PlaceSchema = z.strictObject({
  kind: z.enum(['stop', 'poi']),
  segmentId: SlugSchema,
  id: SlugSchema,
});
const MinuteSchema = z
  .number()
  .int()
  .min(0)
  .max(MINUTES_PER_DAY - 1);
const WindowSchema = z
  .strictObject({ fromMin: MinuteSchema, toMin: MinuteSchema })
  .refine((window) => window.fromMin !== window.toMin, {
    path: ['toMin'],
    message: 'Window must have distinct endpoints',
  });
const CargoSchema = z.discriminatedUnion('size', [
  z.strictObject({
    id: SlugSchema,
    size: z.literal('small'),
    volumeL: z.number().positive(),
    weightKg: z.number().positive(),
  }),
  z.strictObject({
    id: SlugSchema,
    size: z.literal('bulky'),
    slots: z.number().int().min(1).max(SOLO_RACK.slots),
    weightKg: z.number().positive(),
  }),
]);
const StepSchema = z.discriminatedUnion('type', [
  z.strictObject({
    id: SlugSchema,
    type: z.literal('deliver'),
    to: PlaceSchema,
    cargo: z.array(CargoSchema).min(1),
  }),
  z.strictObject({
    id: SlugSchema,
    type: z.literal('photo'),
    at: PlaceSchema,
    poseId: SlugSchema.optional(),
    window: WindowSchema.optional(),
  }),
  z.strictObject({
    id: SlugSchema,
    type: z.literal('visit'),
    at: PlaceSchema,
    window: WindowSchema.optional(),
  }),
  z.strictObject({
    id: SlugSchema,
    type: z.literal('do'),
    at: PlaceSchema,
    action: z.enum(['eat', 'boat', 'rest', 'sleep']),
    mealId: SlugSchema.optional(),
    window: WindowSchema.optional(),
  }),
]);
const QuestSchema = z
  .strictObject({
    id: SlugSchema,
    giver: PlaceSchema,
    seasonIds: z
      .array(SeasonIdSchema)
      .min(1)
      .refine((ids) => new Set(ids).size === ids.length, 'Duplicate seasons')
      .optional(),
    steps: z.array(StepSchema).min(1),
    rewardVnd: z.number().int().min(MIN_REWARD_VND).max(MAX_REWARD_VND).multipleOf(REWARD_STEP_VND),
    keepsakeIds: z
      .array(SlugSchema)
      .refine((ids) => new Set(ids).size === ids.length, 'Duplicate keepsakes'),
  })
  .superRefine((quest, context) => {
    const stepIds = new Set<string>();
    const cargoIds = new Set<string>();
    let slots = 0;
    let weightKg = 0;
    for (const [index, step] of quest.steps.entries()) {
      if (stepIds.has(step.id))
        context.addIssue({
          code: 'custom',
          path: ['steps', index, 'id'],
          message: 'Duplicate step id',
        });
      stepIds.add(step.id);
      if (step.type === 'do' && step.mealId !== undefined && step.action !== 'eat')
        context.addIssue({
          code: 'custom',
          path: ['steps', index, 'mealId'],
          message: 'Only eat may specify a meal',
        });
      if (step.type !== 'deliver') continue;
      if (
        step.to.kind === quest.giver.kind &&
        step.to.segmentId === quest.giver.segmentId &&
        step.to.id === quest.giver.id
      )
        context.addIssue({
          code: 'custom',
          path: ['steps', index, 'to'],
          message: 'Delivery must leave the giver',
        });
      for (const [cargoIndex, cargo] of step.cargo.entries()) {
        if (cargoIds.has(cargo.id))
          context.addIssue({
            code: 'custom',
            path: ['steps', index, 'cargo', cargoIndex, 'id'],
            message: 'Duplicate cargo id',
          });
        cargoIds.add(cargo.id);
        if (cargo.size === 'bulky') {
          slots += cargo.slots;
          weightKg += cargo.weightKg;
        }
      }
    }
    if (slots > SOLO_RACK.slots || weightKg > SOLO_RACK.weightKg + LOAD_EPSILON)
      context.addIssue({
        code: 'custom',
        path: ['steps'],
        message: 'Bulky cargo exceeds solo rack limits',
      });
  });
const QuestsSchema = z.array(QuestSchema).superRefine((quests, context) => {
  const ids = new Set<string>();
  for (const [index, quest] of quests.entries()) {
    if (ids.has(quest.id))
      context.addIssue({ code: 'custom', path: [index, 'id'], message: 'Duplicate quest id' });
    ids.add(quest.id);
  }
});

export function parseQuests(data: unknown): Quest[] {
  const result = QuestsSchema.safeParse(data);
  if (result.success) return result.data;
  const errors = result.error.issues.flatMap((issue) => {
    // Zod báo khóa lạ ở object cha; thêm tên khóa để người viết dữ liệu tìm đúng chỗ.
    const paths =
      issue.code === 'unrecognized_keys'
        ? issue.keys.map((key) => [...issue.path, key])
        : [issue.path];
    return paths.map((path) => `${path.join('.')}: ${issue.message}`);
  });
  throw new Error(`Invalid quests:\n${errors.join('\n')}`);
}
