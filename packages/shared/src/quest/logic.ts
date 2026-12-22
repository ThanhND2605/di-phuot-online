import type { SeasonId } from '../season/season.ts';
import type { CrashTier } from '../sim/crash.ts';
import type {
  Quest,
  QuestRiders,
  QuestRackLimits,
  QuestCargoTotals,
  QuestLog,
  QuestWindow,
  QuestPlace,
  QuestAcceptContext,
  QuestAcceptResult,
  QuestEvent,
  QuestEventContext,
  QuestEventResult,
} from './types.ts';
export const MAX_ACTIVE_QUESTS = 3;
export const createQuestLog: () => QuestLog = () => {
  throw new Error('not implemented');
};
export const isWithinWindow: (_clockMin: number, _window: QuestWindow) => boolean = () => {
  throw new Error('not implemented');
};
export const questOffersAt: (
  _quests: readonly Quest[],
  _log: QuestLog,
  _place: QuestPlace,
  _seasonId: SeasonId,
) => Quest[] = () => {
  throw new Error('not implemented');
};
export const acceptQuest: (
  _log: QuestLog,
  _quest: Quest,
  _ctx: QuestAcceptContext,
) => QuestAcceptResult = () => {
  throw new Error('not implemented');
};
export const questCargoTotals: (
  _log: QuestLog,
  _quests: readonly Quest[],
) => QuestCargoTotals = () => {
  throw new Error('not implemented');
};
export const hasQuestCargo: (_log: QuestLog, _quests: readonly Quest[]) => boolean = () => {
  throw new Error('not implemented');
};
export const applyQuestEvent: (
  _log: QuestLog,
  _event: QuestEvent,
  _ctx: QuestEventContext,
) => QuestEventResult = () => {
  throw new Error('not implemented');
};
export const recordQuestCrash: (
  _log: QuestLog,
  _quests: readonly Quest[],
  _tier: CrashTier,
) => QuestLog = () => {
  throw new Error('not implemented');
};
export const abandonQuest: (_log: QuestLog, _questId: string) => QuestLog = () => {
  throw new Error('not implemented');
};

export const questRackLimits: (_riders: QuestRiders) => QuestRackLimits = () => {
  throw new Error('not implemented');
};
