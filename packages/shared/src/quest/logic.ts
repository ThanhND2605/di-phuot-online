import type { SeasonId } from '../season/season.ts';
import type { CrashTier } from '../sim/crash.ts';
import { timeOfDay } from '../sim/resources.ts';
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
  QuestCargo,
  QuestStep,
} from './types.ts';

export const MAX_ACTIVE_QUESTS = 3;
const SOLO_RACK_SLOTS = 3;
const SOLO_RACK_WEIGHT_KG = 40;
const TANDEM_RACK_SLOTS = 1;
const TANDEM_RACK_WEIGHT_KG = 15;
const REWARD_STEP_VND = 1_000;
const MINUTES_PER_HOUR = 60;
// Tránh từ chối tải đúng biên vì sai số khi cộng các số thập phân.
const LOAD_EPSILON = 1e-9;

export function createQuestLog(): QuestLog {
  return { active: [], doneIds: [] };
}

export function samePlace(left: QuestPlace, right: QuestPlace): boolean {
  return left.kind === right.kind && left.segmentId === right.segmentId && left.id === right.id;
}

export function isWithinWindow(clockMin: number, window: QuestWindow): boolean {
  const time = timeOfDay(clockMin);
  const minute = time.hour * MINUTES_PER_HOUR + time.minute;
  return window.fromMin > window.toMin
    ? minute >= window.fromMin || minute < window.toMin
    : minute >= window.fromMin && minute < window.toMin;
}

export function questOffersAt(
  quests: readonly Quest[],
  log: QuestLog,
  place: QuestPlace,
  seasonId: SeasonId,
): Quest[] {
  return quests.filter(
    (quest) =>
      samePlace(quest.giver, place) &&
      (!quest.seasonIds || quest.seasonIds.includes(seasonId)) &&
      !log.active.some((progress) => progress.questId === quest.id) &&
      !log.doneIds.includes(quest.id),
  );
}

function remainingCargo(quest: Quest | undefined, stepIndex: number): QuestCargo[] {
  return (
    quest?.steps.slice(stepIndex).flatMap((step) => (step.type === 'deliver' ? step.cargo : [])) ??
    []
  );
}

export function questRackLimits(riders: QuestRiders): QuestRackLimits {
  return riders === 1
    ? { slots: SOLO_RACK_SLOTS, weightKg: SOLO_RACK_WEIGHT_KG }
    : { slots: TANDEM_RACK_SLOTS, weightKg: TANDEM_RACK_WEIGHT_KG };
}

export function questCargoTotals(log: QuestLog, quests: readonly Quest[]): QuestCargoTotals {
  const totals: QuestCargoTotals = {
    pack: { volumeL: 0, weightKg: 0 },
    rack: { slots: 0, weightKg: 0 },
    weightKg: 0,
  };
  for (const progress of log.active) {
    for (const cargo of remainingCargo(
      quests.find((quest) => quest.id === progress.questId),
      progress.stepIndex,
    )) {
      switch (cargo.size) {
        case 'small':
          totals.pack.volumeL += cargo.volumeL;
          totals.pack.weightKg += cargo.weightKg;
          break;
        case 'bulky':
          totals.rack.slots += cargo.slots;
          totals.rack.weightKg += cargo.weightKg;
          break;
      }
      totals.weightKg += cargo.weightKg;
    }
  }
  return totals;
}

export function hasQuestCargo(log: QuestLog, quests: readonly Quest[]): boolean {
  return log.active.some(
    (progress) =>
      remainingCargo(
        quests.find((quest) => quest.id === progress.questId),
        progress.stepIndex,
      ).length > 0,
  );
}

export function acceptQuest(
  log: QuestLog,
  quest: Quest,
  context: QuestAcceptContext,
): QuestAcceptResult {
  if (log.active.some((progress) => progress.questId === quest.id))
    return { ok: false, reason: 'alreadyActive' };
  if (log.doneIds.includes(quest.id)) return { ok: false, reason: 'alreadyDone' };
  if (!samePlace(quest.giver, context.place)) return { ok: false, reason: 'wrongPlace' };
  if (quest.seasonIds && !quest.seasonIds.includes(context.seasonId))
    return { ok: false, reason: 'wrongSeason' };
  if (log.active.length >= MAX_ACTIVE_QUESTS) return { ok: false, reason: 'tooMany' };
  const incoming = remainingCargo(quest, 0);
  const newLog: QuestLog = {
    active: [
      ...log.active,
      {
        questId: quest.id,
        stepIndex: 0,
        damaged: false,
        // Không bonus thì không có khóa, để save cũ giữ nguyên hình dạng.
        ...(context.packingBonusVnd === undefined
          ? {}
          : { packingBonusVnd: context.packingBonusVnd }),
      },
    ],
    doneIds: [...log.doneIds],
  };
  const totals = questCargoTotals(newLog, [
    ...context.quests.filter((entry) => entry.id !== quest.id),
    quest,
  ]);
  if (incoming.some((cargo) => cargo.size === 'small')) {
    if (context.pack.volumeL + totals.pack.volumeL > context.limits.volumeL + LOAD_EPSILON)
      return { ok: false, reason: 'overVolume' };
    if (context.pack.weightKg + totals.pack.weightKg > context.limits.weightKg + LOAD_EPSILON)
      return { ok: false, reason: 'overWeight' };
  }
  // Ghép đôi có thể làm giá quá tải sẵn; việc không thêm bulky vẫn nhận được.
  if (incoming.some((cargo) => cargo.size === 'bulky')) {
    const limits = questRackLimits(context.riders);
    if (totals.rack.slots > limits.slots) return { ok: false, reason: 'overRackSlots' };
    if (totals.rack.weightKg > limits.weightKg + LOAD_EPSILON)
      return { ok: false, reason: 'overRackWeight' };
  }
  return { ok: true, log: newLog };
}

export function matchesStep(step: QuestStep, event: QuestEvent, clockMin: number): boolean {
  if ('window' in step && step.window && !isWithinWindow(clockMin, step.window)) return false;
  switch (step.type) {
    case 'deliver':
      return event.type === 'talk' && samePlace(step.to, event.place);
    case 'visit':
      return event.type === 'talk' && samePlace(step.at, event.place);
    case 'photo':
      return (
        event.type === 'photo' &&
        samePlace(step.at, event.place) &&
        (step.poseId === undefined || step.poseId === event.poseId)
      );
    case 'do':
      return (
        event.type === 'do' &&
        samePlace(step.at, event.place) &&
        step.action === event.action &&
        (step.mealId === undefined || step.mealId === event.mealId)
      );
  }
}

export function applyQuestEvent(
  log: QuestLog,
  event: QuestEvent,
  context: QuestEventContext,
): QuestEventResult {
  const result: QuestEventResult = {
    log: { active: [], doneIds: [...log.doneIds] },
    completed: [],
    rewards: [],
  };
  const owned = new Set(context.ownedKeepsakeIds);
  for (const progress of log.active) {
    const quest = context.quests.find((entry) => entry.id === progress.questId);
    const step = quest?.steps[progress.stepIndex];
    if (!quest || !step || !matchesStep(step, event, context.clockMin)) {
      result.log.active.push(progress);
      continue;
    }
    result.completed.push({ questId: quest.id, stepId: step.id });
    const stepIndex = progress.stepIndex + 1;
    if (stepIndex < quest.steps.length) result.log.active.push({ ...progress, stepIndex });
    else {
      result.log.doneIds.push(quest.id);
      const keepsakeIds = quest.keepsakeIds.filter((id) => {
        if (owned.has(id)) return false;
        owned.add(id);
        return true;
      });
      result.rewards.push({
        questId: quest.id,
        keepsakeIds,
        moneyVnd: questRewardVnd(quest, progress.damaged, progress.packingBonusVnd),
      });
    }
  }
  return result;
}

export function questRewardVnd(
  quest: Pick<Quest, 'rewardVnd'>,
  damaged: boolean,
  bonusVnd = 0,
): number {
  // Làm tròn một lần trên tổng; làm tròn từng nửa sẽ lệch lên.
  const total = quest.rewardVnd + bonusVnd;
  return damaged ? Math.ceil(total / 2 / REWARD_STEP_VND) * REWARD_STEP_VND : total;
}

export function recordQuestCrash(
  log: QuestLog,
  quests: readonly Quest[],
  tier: CrashTier,
): QuestLog {
  return {
    ...log,
    active: log.active.map((progress) =>
      tier === 'heavy' &&
      remainingCargo(
        quests.find((quest) => quest.id === progress.questId),
        progress.stepIndex,
      ).length > 0
        ? { ...progress, damaged: true }
        : progress,
    ),
  };
}

export function abandonQuest(log: QuestLog, questId: string): QuestLog {
  return { ...log, active: log.active.filter((progress) => progress.questId !== questId) };
}
