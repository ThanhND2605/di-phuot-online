import type { SeasonId } from '../season/season.ts';
import { matchesStep, questOffersAt, samePlace } from './logic.ts';
import type { Quest, QuestLog, QuestMapMark, QuestPlace } from './types.ts';

export function questMapMarks(
  quests: readonly Quest[],
  log: QuestLog,
  seasonId: SeasonId,
): QuestMapMark[] {
  const marks: QuestMapMark[] = [];
  const add = (place: QuestPlace, kind: QuestMapMark['kind'], questId: string) => {
    const existing = marks.find((mark) => samePlace(mark.place, place));
    if (existing) {
      if (existing.kind === kind && !existing.questIds.includes(questId))
        existing.questIds.push(questId);
    } else marks.push({ place, kind, questIds: [questId] });
  };
  for (const progress of log.active) {
    const step = quests.find((quest) => quest.id === progress.questId)?.steps[progress.stepIndex];
    if (step) add(step.type === 'deliver' ? step.to : step.at, 'target', progress.questId);
  }
  for (const quest of quests) {
    if (questOffersAt(quests, log, quest.giver, seasonId).some((offer) => offer.id === quest.id))
      add(quest.giver, 'offer', quest.id);
  }
  return marks;
}

export function questTalksAt(
  quests: readonly Quest[],
  log: QuestLog,
  place: QuestPlace,
  clockMin: number,
): { questId: string; stepId: string }[] {
  return log.active.flatMap((progress) => {
    const step = quests.find((quest) => quest.id === progress.questId)?.steps[progress.stepIndex];
    return step && matchesStep(step, { type: 'talk', place }, clockMin)
      ? [{ questId: progress.questId, stepId: step.id }]
      : [];
  });
}
