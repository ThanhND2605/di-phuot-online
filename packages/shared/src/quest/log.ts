import { z } from 'zod';
import { MAX_ACTIVE_QUESTS } from './logic.ts';
import type { Quest, QuestLog } from './types.ts';

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Must be a lowercase slug');
const uniqueIds = z.array(slug).refine((ids) => new Set(ids).size === ids.length, {
  message: 'IDs must be unique',
});

export const QuestLogSchema: z.ZodType<QuestLog> = z
  .object({
    active: z
      .array(
        z
          .object({
            questId: slug,
            stepIndex: z.number().int().nonnegative(),
            damaged: z.boolean(),
            packingBonusVnd: z.number().int().positive().optional(),
          })
          .strict(),
      )
      .max(MAX_ACTIVE_QUESTS)
      .refine((active) => new Set(active.map((entry) => entry.questId)).size === active.length, {
        message: 'Active quest IDs must be unique',
      }),
    doneIds: uniqueIds,
  })
  .strict()
  .refine((log) => !log.active.some((entry) => log.doneIds.includes(entry.questId)), {
    path: ['doneIds'],
    message: 'Completed quests must not be active',
  });

export function reconcileQuestLog(log: QuestLog, quests: readonly Quest[]): QuestLog {
  const catalog = new Map(quests.map((quest) => [quest.id, quest]));
  return {
    active: log.active
      .filter((entry) => {
        const quest = catalog.get(entry.questId);
        return quest !== undefined && entry.stepIndex < quest.steps.length;
      })
      .map((entry) => ({ ...entry })),
    doneIds: [...log.doneIds],
  };
}

const KeepsakeCollectionSchema = z.object({ version: z.literal(1), ids: uniqueIds }).strict();

export function parseKeepsakeCollection(data: unknown): { version: 1; ids: string[] } {
  const result = KeepsakeCollectionSchema.safeParse(data);
  if (!result.success) throw new Error(`Invalid keepsake collection: ${result.error.message}`);
  return result.data;
}
