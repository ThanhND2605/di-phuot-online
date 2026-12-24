import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { initEventState } from '../events/scheduler.ts';
import { parseSave, serializeSave, type SaveGame } from '../save/schema.ts';
import { createInitialState } from '../sim/step.ts';
import { QuestLogSchema, reconcileQuestLog } from './log.ts';
import {
  abandonQuest,
  acceptQuest,
  applyQuestEvent,
  createQuestLog,
  recordQuestCrash,
} from './logic.ts';
import type { Quest, QuestAcceptContext, QuestLog, QuestPlace } from './types.ts';

// Contract: accepting may carry a packing bonus. It lives on that quest's progress, pays out only
// with the final reward, and is halved together with it when the cargo was damaged.
const BONUS = 10_000;
const place = (id: string): QuestPlace => ({ kind: 'stop', segmentId: 'road', id });
const giver = place('giver');
const [near, far] = [place('near'), place('far')];

function delivery(id: string, rewardVnd = 110_000): Quest {
  return {
    id,
    giver,
    steps: [
      {
        id: 'first',
        type: 'deliver',
        to: near,
        cargo: [{ id: 'jar', size: 'small', volumeL: 2, weightKg: 2.5 }],
      },
      {
        id: 'second',
        type: 'deliver',
        to: far,
        cargo: [{ id: 'box', size: 'bulky', slots: 1, weightKg: 10 }],
      },
    ],
    rewardVnd,
    keepsakeIds: [],
  };
}
const honey = delivery('honey');

const context = (over: Partial<QuestAcceptContext> = {}): QuestAcceptContext => ({
  quests: [honey],
  place: giver,
  seasonId: 'hoa-dao',
  pack: { volumeL: 0, weightKg: 0 },
  limits: { volumeL: 40, weightKg: 15 },
  riders: 1,
  ...over,
});

function accept(log: QuestLog, quest: Quest, over: Partial<QuestAcceptContext> = {}): QuestLog {
  const result = acceptQuest(log, quest, context({ quests: [quest], ...over }));
  if (!result.ok) throw new Error(result.reason);
  return result.log;
}

const talk = (log: QuestLog, quests: readonly Quest[], at: QuestPlace) =>
  applyQuestEvent(
    log,
    { type: 'talk', place: at },
    { quests, clockMin: 600, ownedKeepsakeIds: [] },
  );

/** Delivers both parcels and returns the money of every reward paid on the way. */
function deliverAll(log: QuestLog, quest: Quest): number[] {
  const halfway = talk(log, [quest], near);
  const end = talk(halfway.log, [quest], far);
  return [...halfway.rewards, ...end.rewards].map((reward) => reward.moneyVnd);
}

describe('accepting with a packing bonus', () => {
  it('keeps the bonus on the new quest only, without touching the given log', () => {
    const other = delivery('other');
    const before = accept(createQuestLog(), other);
    const snapshot = JSON.stringify(before);
    const after = accept(before, honey, { quests: [honey, other], packingBonusVnd: BONUS });
    expect(after.active).toStrictEqual([
      { questId: 'other', stepIndex: 0, damaged: false },
      { questId: 'honey', stepIndex: 0, damaged: false, packingBonusVnd: BONUS },
    ]);
    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it('keeps the old progress shape without one', () => {
    expect(accept(createQuestLog(), honey).active).toStrictEqual([
      { questId: 'honey', stepIndex: 0, damaged: false },
    ]);
  });

  const active = (...ids: string[]): QuestLog => ({
    active: ids.map((questId) => ({ questId, stepIndex: 0, damaged: false })),
    doneIds: [],
  });
  it.each<{ reason: string; log?: QuestLog; quest?: Quest; over?: Partial<QuestAcceptContext> }>([
    { reason: 'alreadyActive', log: active('honey') },
    { reason: 'alreadyDone', log: { active: [], doneIds: ['honey'] } },
    { reason: 'wrongPlace', over: { place: near } },
    { reason: 'wrongSeason', quest: { ...honey, seasonIds: ['tam-giac-mach'] } },
    { reason: 'tooMany', log: active('a', 'b', 'c') },
    { reason: 'overVolume', over: { pack: { volumeL: 39, weightKg: 0 } } },
    { reason: 'overWeight', over: { pack: { volumeL: 0, weightKg: 13 } } },
    { reason: 'overRackSlots', log: active('held'), over: { riders: 2 } },
    { reason: 'overRackWeight', log: active('heavy') },
  ])('never bends the $reason rule', ({ reason, log = createQuestLog(), quest = honey, over }) => {
    const held = delivery('held');
    const heavy: Quest = {
      ...held,
      id: 'heavy',
      steps: [
        {
          id: 'load',
          type: 'deliver',
          to: far,
          cargo: [{ id: 'load', size: 'bulky', slots: 1, weightKg: 30.5 }],
        },
      ],
    };
    const accepting = context({ quests: [quest, held, heavy], ...over, packingBonusVnd: BONUS });
    expect(acceptQuest(log, quest, accepting)).toEqual({ ok: false, reason });
  });
});

describe('paying the packing bonus', () => {
  const packed = () => accept(createQuestLog(), honey, { packingBonusVnd: BONUS });

  it('pays nothing at the first delivery and everything once at the last', () => {
    const halfway = talk(packed(), [honey], near);
    expect(halfway.rewards).toEqual([]);
    expect(halfway.log.active).toStrictEqual([
      { questId: 'honey', stepIndex: 1, damaged: false, packingBonusVnd: BONUS },
    ]);
    const end = talk(halfway.log, [honey], far);
    expect(end.rewards).toEqual([{ questId: 'honey', moneyVnd: 120_000, keepsakeIds: [] }]);
    expect(end.log).toEqual({ active: [], doneIds: ['honey'] });
    expect(talk(end.log, [honey], far).rewards).toEqual([]);
  });

  it('pays the plain reward without a bonus', () => {
    expect(deliverAll(accept(createQuestLog(), honey), honey)).toEqual([110_000]);
  });

  it('pays each quest its own bonus when several finish together', () => {
    const plain = delivery('plain', 70_000);
    const both = accept(packed(), plain, { quests: [honey, plain] });
    const end = talk(talk(both, [honey, plain], near).log, [honey, plain], far);
    expect(end.rewards.map(({ questId, moneyVnd }) => [questId, moneyVnd])).toEqual([
      ['honey', 120_000],
      ['plain', 70_000],
    ]);
  });

  it('halves reward and bonus together after a heavy crash only', () => {
    for (const [tier, paid] of [
      ['light', 120_000],
      ['scrape', 120_000],
      ['heavy', 60_000],
    ] as const) {
      const crashed = recordQuestCrash(packed(), [honey], tier);
      expect(crashed.active[0]?.packingBonusVnd).toBe(BONUS);
      expect(deliverAll(crashed, honey)).toEqual([paid]);
    }
  });

  it('rounds the halved total once, not each half', () => {
    // 61.000 + 5.000 halves to 33.000; rounding each half up first would give 34.000.
    const quest = delivery('odd', 61_000);
    const log = accept(createQuestLog(), quest, { packingBonusVnd: 5000 });
    expect(deliverAll(recordQuestCrash(log, [quest], 'heavy'), quest)).toEqual([33_000]);
  });

  it('pays the full total, or half of it rounded up to a thousand', () => {
    const thousands = (min: number, max: number) =>
      fc.integer({ min, max }).map((count) => count * 1000);
    fc.assert(
      fc.property(thousands(1, 500), thousands(1, 50), fc.boolean(), (reward, bonus, damaged) => {
        const quest = delivery('any', reward);
        const log = accept(createQuestLog(), quest, { packingBonusVnd: bonus });
        const ridden = damaged ? recordQuestCrash(log, [quest], 'heavy') : log;
        const total = reward + bonus;
        expect(deliverAll(ridden, quest)).toEqual([
          damaged ? Math.ceil(total / 2000) * 1000 : total,
        ]);
      }),
    );
  });
});

describe('giving a packed quest up', () => {
  it('drops the bonus, so taking the quest again pays the plain reward', () => {
    const packed = accept(createQuestLog(), honey, { packingBonusVnd: BONUS });
    const dropped = abandonQuest(packed, 'honey');
    expect(dropped).toEqual({ active: [], doneIds: [] });
    expect(deliverAll(accept(dropped, honey), honey)).toEqual([110_000]);
  });

  it('never stacks the bonus over repeated tries', () => {
    let log = createQuestLog();
    for (let i = 0; i < 3; i += 1) {
      log = accept(abandonQuest(log, 'honey'), honey, { packingBonusVnd: BONUS });
    }
    expect(deliverAll(log, honey)).toEqual([120_000]);
  });
});

describe('saving the packing bonus', () => {
  function saveWith(quests: QuestLog): SaveGame {
    const sim = createInitialState(
      {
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
      },
      42,
      1,
    );
    return {
      version: 1,
      savedAt: 1_800_000_000_000,
      tripId: 'trip-42',
      seed: 42,
      difficultyId: 'phuot',
      bikeId: 'wave',
      realWeather: false,
      quests,
      sim,
      ride: { distM: 0, lateralM: 0 },
      inventory: {},
      eventState: initEventState(42),
      pendingEventIds: [],
      stats: { startClockMin: sim.clockMin, breakdowns: 0, playS: 0, finished: false },
    };
  }

  it('survives a version 1 save halfway through and still pays', () => {
    const packed = accept(createQuestLog(), honey, { packingBonusVnd: BONUS });
    const halfway = talk(packed, [honey], near).log;
    const parsed = parseSave(serializeSave(saveWith(halfway)));
    if (!parsed.ok) throw new Error(parsed.reason);
    const restored = reconcileQuestLog(parsed.save.quests ?? createQuestLog(), [honey]);
    expect(restored).toStrictEqual(halfway);
    expect(talk(restored, [honey], far).rewards.map((reward) => reward.moneyVnd)).toEqual([
      120_000,
    ]);
  });

  it('reads an old save back in its old shape', () => {
    const old: QuestLog = {
      active: [{ questId: 'honey', stepIndex: 1, damaged: true }],
      doneIds: ['letter'],
    };
    const parsed = parseSave(serializeSave(saveWith(old)));
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.save.quests).toStrictEqual(old);
  });

  it('accepts whole dong only', () => {
    const accepts = (packingBonusVnd: unknown) =>
      QuestLogSchema.safeParse({
        active: [{ questId: 'honey', stepIndex: 0, damaged: false, packingBonusVnd }],
        doneIds: [],
      }).success;
    expect(accepts(BONUS)).toBe(true);
    expect([-BONUS, 0.5, Number.NaN, Infinity, String(BONUS), null].map(accepts)).toEqual(
      Array(6).fill(false),
    );
  });
});
