import { expect, it } from 'vitest';
import {
  createInitialState,
  initEventState,
  SaveGameSchema,
  SAVE_VERSION,
  parseSave,
  serializeSave,
  parseGroupSave,
  serializeGroupSave,
  type SaveGame,
  type DifficultyParams,
} from '@phuot/shared';
const difficulty: DifficultyParams = {
  id: 'phuot',
  fuelMul: 1,
  staminaMul: 1,
  hungerMul: 1,
  wearMul: 1,
  failureMul: 1,
  fuelCanRunOut: true,
  failuresEnabled: true,
  fastTravel: true,
  startMoneyVnd: 2_000_000,
};

function validSave(): SaveGame {
  const sim = createInitialState(difficulty, 42, 1);
  return {
    version: 1,
    savedAt: 1_800_000_000_000,
    tripId: 'trip-42',
    seed: 42,
    difficultyId: 'phuot',
    bikeId: 'wave-alpha',
    realWeather: true,
    sim: { ...sim, clockMin: sim.clockMin + 60, odometerM: 12_345 },
    ride: { distM: 12_000, lateralM: -0.5 },
    inventory: { raincoat: 1, 'patch-kit': 2 },
    eventState: { ...initEventState(42), lastEventM: 10_000, counts: { 'thung-sam': 1 } },
    pendingEventIds: ['thung-sam'],
    stats: { startClockMin: sim.clockMin, breakdowns: 1, playS: 1200, finished: false },
  };
}

const progress = { questId: 'letter', stepIndex: 0, damaged: false };
const invalidLogs = [
  {
    name: 'four active',
    log: { active: ['a', 'b', 'c', 'd'].map((questId) => ({ ...progress, questId })), doneIds: [] },
    path: ['active'],
  },
  {
    name: 'duplicate active',
    log: { active: [progress, progress], doneIds: [] },
    path: ['active'],
  },
  { name: 'duplicate done', log: { active: [], doneIds: ['a', 'a'] }, path: ['doneIds'] },
  { name: 'overlap', log: { active: [progress], doneIds: ['letter'] }, path: ['doneIds'] },
  ...[-1, 0.5].map((stepIndex) => ({
    name: 'step ' + stepIndex,
    log: { active: [{ ...progress, stepIndex }], doneIds: [] },
    path: ['active', 0, 'stepIndex'],
  })),
  { name: 'unknown root key', log: { active: [], doneIds: [], extra: true }, path: [] },
  {
    name: 'unknown progress key',
    log: { active: [{ ...progress, extra: true }], doneIds: [] },
    path: ['active', 0],
  },
  {
    name: 'bad quest slug',
    log: { active: [{ ...progress, questId: 'Bad slug' }], doneIds: [] },
    path: ['active', 0, 'questId'],
  },
  { name: 'bad done slug', log: { active: [], doneIds: ['Bad slug'] }, path: ['doneIds', 0] },
  {
    name: 'bad damaged',
    log: { active: [{ ...progress, damaged: 'yes' }], doneIds: [] },
    path: ['active', 0, 'damaged'],
  },
];
it('keeps legacy save exactly and version 1 without injecting quests', () => {
  const save = validSave();
  expect(SAVE_VERSION).toBe(1);
  const result = parseSave(serializeSave(save));
  expect(result).toEqual({ ok: true, save });
  if (!result.ok) throw new Error(result.reason);
  expect(Object.hasOwn(result.save, 'quests')).toBe(false);
});
it.each([
  { active: [], doneIds: [] },
  { active: [progress], doneIds: ['removed'] },
])('round trips quest log %j in solo and group saves', (quests) => {
  const save = { ...validSave(), quests };
  expect(parseSave(JSON.stringify(save))).toEqual({ ok: true, save });
  expect(parseSave(serializeSave(save))).toEqual({ ok: true, save });
  const groupSave = { version: 1 as const, roomCode: 'ABC234', save };
  expect(parseGroupSave(JSON.stringify(groupSave))).toEqual({ ok: true, groupSave });
  expect(parseGroupSave(serializeGroupSave(groupSave))).toEqual({ ok: true, groupSave });
});
it.each(invalidLogs)('parseSave rejects $name', ({ log }) => {
  const valid = { ...validSave(), quests: { active: [progress], doneIds: ['done'] } };
  expect(parseSave(JSON.stringify(valid))).toEqual({ ok: true, save: valid });
  expect(parseSave(JSON.stringify({ ...validSave(), quests: log }))).toEqual({
    ok: false,
    reason: 'invalid',
  });
});
it.each(invalidLogs)('Zod points to quests field for $name', ({ log, path }) => {
  const valid = { ...validSave(), quests: { active: [progress], doneIds: ['done'] } };
  expect(parseSave(JSON.stringify(valid))).toEqual({ ok: true, save: valid });
  const result = SaveGameSchema.safeParse({ ...validSave(), quests: log });
  if (result.success) throw new Error('Expected Zod validation failure');
  expect(result.error.name).toBe('ZodError');
  expect(
    result.error.issues.some(
      (issue) =>
        issue.path.length >= path.length + 1 &&
        ['quests', ...path].every((part, i) => issue.path[i] === part),
    ),
  ).toBe(true);
});

it('round trips GroupSave containing quest progress independently', () => {
  const save = { ...validSave(), quests: { active: [progress], doneIds: ['removed'] } };
  const groupSave = { version: 1 as const, roomCode: 'ABC234', save };
  expect(parseGroupSave(JSON.stringify(groupSave))).toEqual({ ok: true, groupSave });
  expect(parseGroupSave(serializeGroupSave(groupSave))).toEqual({ ok: true, groupSave });
});
it('legacy GroupSave round trips without injecting quests', () => {
  const groupSave = { version: 1 as const, roomCode: 'ABC234', save: validSave() };
  expect(parseGroupSave(serializeGroupSave(groupSave))).toEqual({ ok: true, groupSave });
});
