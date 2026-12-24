import type { PackLimits } from '../prep/types.ts';
import type { SeasonId } from '../season/season.ts';
export type QuestPlace = { kind: 'stop' | 'poi'; segmentId: string; id: string };
export type QuestWindow = { fromMin: number; toMin: number };
export type QuestCargo =
  | { id: string; size: 'small'; volumeL: number; weightKg: number }
  | { id: string; size: 'bulky'; slots: number; weightKg: number };
export type QuestRiders = 1 | 2;
export type QuestRackLimits = { slots: number; weightKg: number };
export type QuestCargoTotals = {
  pack: { volumeL: number; weightKg: number };
  rack: QuestRackLimits;
  weightKg: number;
};
export type QuestAction = 'eat' | 'boat' | 'rest' | 'sleep';
export type QuestStep =
  | { id: string; type: 'deliver'; to: QuestPlace; cargo: QuestCargo[] }
  | { id: string; type: 'photo'; at: QuestPlace; poseId?: string; window?: QuestWindow }
  | { id: string; type: 'visit'; at: QuestPlace; window?: QuestWindow }
  | {
      id: string;
      type: 'do';
      at: QuestPlace;
      action: QuestAction;
      mealId?: string;
      window?: QuestWindow;
    };
export type Quest = {
  id: string;
  giver: QuestPlace;
  seasonIds?: SeasonId[];
  steps: QuestStep[];
  rewardVnd: number;
  keepsakeIds: string[];
};
export type QuestProgress = {
  questId: string;
  stepIndex: number;
  damaged: boolean;
  packingBonusVnd?: number;
};
export type QuestLog = { active: QuestProgress[]; doneIds: string[] };
export type QuestAcceptContext = {
  quests: readonly Quest[];
  place: QuestPlace;
  seasonId: SeasonId;
  pack: { volumeL: number; weightKg: number };
  limits: PackLimits;
  riders: QuestRiders;
  packingBonusVnd?: number;
};
export type QuestAcceptReason =
  | 'alreadyActive'
  | 'alreadyDone'
  | 'wrongPlace'
  | 'wrongSeason'
  | 'tooMany'
  | 'overVolume'
  | 'overWeight'
  | 'overRackSlots'
  | 'overRackWeight';
export type QuestAcceptResult =
  { ok: true; log: QuestLog } | { ok: false; reason: QuestAcceptReason };
export type QuestEvent =
  | { type: 'talk'; place: QuestPlace }
  | { type: 'photo'; place: QuestPlace; poseId: string }
  | { type: 'do'; place: QuestPlace; action: QuestAction; mealId?: string };
export type QuestEventContext = {
  quests: readonly Quest[];
  clockMin: number;
  ownedKeepsakeIds: readonly string[];
};
export type QuestReward = { questId: string; moneyVnd: number; keepsakeIds: string[] };
export type QuestEventResult = {
  log: QuestLog;
  completed: { questId: string; stepId: string }[];
  rewards: QuestReward[];
};

export type QuestMapMark = { place: QuestPlace; kind: 'target' | 'offer'; questIds: string[] };
