import { expect, it } from 'vitest';
import {
  QuestLogSchema,
  reconcileQuestLog,
  acceptQuest,
  applyQuestEvent,
  createQuestLog,
  type QuestEvent,
  type QuestLog,
} from '@phuot/shared';
import { quests } from './index';
it.each(quests)('accept and every event for real quest $id produce valid logs', (quest) => {
  const accepted = acceptQuest(createQuestLog(), quest, {
    quests,
    place: quest.giver,
    seasonId: quest.seasonIds?.[0] ?? 'hoa-dao',
    pack: { volumeL: 0, weightKg: 0 },
    limits: { volumeL: 40, weightKg: 15 },
    riders: 1,
  });
  if (!accepted.ok) throw new Error(accepted.reason);
  let log = accepted.log;
  expect(QuestLogSchema.parse(log)).toEqual(log);
  for (const step of quest.steps) {
    const event: QuestEvent =
      step.type === 'deliver'
        ? { type: 'talk', place: step.to }
        : step.type === 'photo'
          ? { type: 'photo', place: step.at, poseId: step.poseId ?? 'default' }
          : step.type === 'visit'
            ? { type: 'talk', place: step.at }
            : {
                type: 'do',
                place: step.at,
                action: step.action,
                ...(step.mealId === undefined ? {} : { mealId: step.mealId }),
              };
    log = applyQuestEvent(log, event, {
      quests,
      clockMin: 'window' in step && step.window ? step.window.fromMin : 720,
      ownedKeepsakeIds: [],
    }).log;
    expect(QuestLogSchema.parse(log)).toEqual(log);
  }
  expect(log).toEqual({ active: [], doneIds: [quest.id] });
});

it('reconciles valid real progress unchanged including order and damage', () => {
  const active = quests
    .slice(0, 3)
    .map((quest) => ({ questId: quest.id, stepIndex: quest.steps.length - 1, damaged: true }));
  const log: QuestLog = { active, doneIds: ['removed-done'] };
  const before: unknown = JSON.parse(JSON.stringify(log));
  expect(reconcileQuestLog(log, quests)).toEqual(log);
  expect(log).toEqual(before);
});
