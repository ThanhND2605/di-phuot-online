import { z } from 'zod';
import type { Quest, QuestLog } from './types.ts';

export const QuestLogSchema: z.ZodType<QuestLog> = z.never();

export function reconcileQuestLog(_log: QuestLog, _quests: readonly Quest[]): QuestLog {
  void _log;
  void _quests;
  throw new Error('T34 N4a not implemented');
}

export function parseKeepsakeCollection(_data: unknown): { version: 1; ids: string[] } {
  void _data;
  throw new Error('T34 N4a not implemented');
}
