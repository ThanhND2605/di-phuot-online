import { expect, it } from 'vitest';
import fc from 'fast-check';
import { QuestLogSchema, parseKeepsakeCollection, reconcileQuestLog } from './log';
import { createQuestLog } from './logic';
import type { Quest, QuestLog } from './types';

const place = { kind: 'stop' as const, segmentId: 'road', id: 'stop' };
const quests: Quest[] = ['first', 'second'].map((id) => ({
  id,
  giver: place,
  steps: [
    { id: 'visit', type: 'visit', at: place },
    { id: 'again', type: 'visit', at: place },
  ],
  rewardVnd: 50000,
  keepsakeIds: [],
}));

it('accepts empty and three active quests with unknown completed ids', () => {
  expect(QuestLogSchema.parse(createQuestLog())).toEqual({ active: [], doneIds: [] });
  const log = {
    active: ['a', 'b', 'c'].map((questId) => ({ questId, stepIndex: 0, damaged: false })),
    doneIds: ['removed'],
  };
  expect(QuestLogSchema.parse(log)).toEqual(log);
});

it('reconciles removed and shortened quests, preserves order, damage and unknown done ids without mutation', () => {
  const first = quests[0];
  const second = quests[1];
  if (first === undefined || second === undefined) throw new Error('Missing quests');
  const log: QuestLog = {
    active: [
      { questId: second.id, stepIndex: 0, damaged: true },
      { questId: 'removed', stepIndex: 0, damaged: false },
      { questId: first.id, stepIndex: first.steps.length, damaged: false },
    ],
    doneIds: ['unknown-done'],
  };
  const before: unknown = JSON.parse(JSON.stringify(log));
  const catalog: unknown = JSON.parse(JSON.stringify(quests));
  expect(reconcileQuestLog(log, quests)).toEqual({
    active: [log.active[0]],
    doneIds: ['unknown-done'],
  });
  expect(log).toEqual(before);
  expect(quests).toEqual(catalog);
});

it('reconciliation is idempotent and preserves schema validity', () => {
  const progress = fc.record({
    questId: fc.constantFrom(...quests.map((q) => q.id), 'removed'),
    stepIndex: fc.integer({ min: 0, max: 20 }),
    damaged: fc.boolean(),
  });
  fc.assert(
    fc.property(
      fc.uniqueArray(progress, { selector: (p) => p.questId, maxLength: 3 }),
      (active) => {
        const log = { active, doneIds: ['unknown-done'] };
        expect(QuestLogSchema.parse(log)).toEqual(log);
        const result = reconcileQuestLog(log, quests);
        expect(QuestLogSchema.parse(result)).toEqual(result);
        expect(reconcileQuestLog(result, quests)).toEqual(result);
      },
    ),
  );
});

it('parses keepsakes including removed ids without changing their order', () => {
  const data = { version: 1, ids: ['sticker', 'removed-keepsake'] };
  expect(parseKeepsakeCollection(data)).toEqual(data);
  expect(parseKeepsakeCollection({ version: 1, ids: [] })).toEqual({ version: 1, ids: [] });
});
it.each(
  [
    null,
    [],
    {},
    { version: 2, ids: [] },
    { version: 1, ids: ['a', 'a'] },
    { version: 1, ids: ['Bad slug'] },
    { version: 1, ids: [], extra: true },
    { version: 1, ids: [4] },
  ].map((data) => ({ data })),
)('rejects invalid collection $data with the public error', ({ data }) => {
  expect(() => parseKeepsakeCollection(data)).toThrowError(/^Invalid keepsake collection/);
});

it('retains multiple surviving entries in their input order and drops indices beyond the end', () => {
  const log: QuestLog = {
    active: [
      { questId: 'second', stepIndex: 1, damaged: true },
      { questId: 'first', stepIndex: 0, damaged: false },
      { questId: 'removed', stepIndex: 99, damaged: true },
    ],
    doneIds: ['older', 'unknown-done'],
  };
  expect(reconcileQuestLog(log, quests)).toEqual({
    active: [
      { questId: 'second', stepIndex: 1, damaged: true },
      { questId: 'first', stepIndex: 0, damaged: false },
    ],
    doneIds: ['older', 'unknown-done'],
  });
  expect(
    reconcileQuestLog(
      { active: [{ questId: 'first', stepIndex: 3, damaged: false }], doneIds: [] },
      quests,
    ),
  ).toEqual({ active: [], doneIds: [] });
});
