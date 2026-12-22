import { describe, expect, it } from 'vitest';
import { acceptQuest, applyQuestEvent, isWithinWindow, questOffersAt } from './logic.ts';
import { parseQuests } from './schema.ts';
import type { Quest, QuestCargo, QuestEvent, QuestLog, QuestPlace, QuestStep } from './types.ts';

// Các ca này bịt lỗ mà mutation testing tìm ra trong bộ test chấp nhận của N1.
const giver: QuestPlace = { kind: 'stop', segmentId: 'road', id: 'start' };
const here: QuestPlace = { kind: 'poi', segmentId: 'road', id: 'end' };
const visit: QuestStep = { id: 'visit', type: 'visit', at: here };
const empty: QuestLog = { active: [], doneIds: [] };

function quest(steps: QuestStep[], id = 'help'): Quest {
  return { id, giver, steps, rewardVnd: 100_000, keepsakeIds: [] };
}
function deliver(...cargo: QuestCargo[]): QuestStep {
  return { id: 'deliver', type: 'deliver', to: here, cargo };
}
function rack(id: string, weightKg: number): QuestCargo {
  return { id, size: 'bulky', slots: 1, weightKg };
}
function bag(id: string, volumeL: number, weightKg: number): QuestCargo {
  return { id, size: 'small', volumeL, weightKg };
}
function context(quests: readonly Quest[]) {
  return {
    quests,
    place: giver,
    seasonId: 'hoa-dao' as const,
    pack: { volumeL: 0, weightKg: 0 },
    limits: { volumeL: 10, weightKg: 10 },
    riders: 1 as const,
  };
}
function completed(step: QuestStep, event: QuestEvent): string[] {
  const q = quest([step]);
  const log: QuestLog = {
    active: [{ questId: q.id, stepIndex: 0, damaged: false }],
    doneIds: [],
  };
  const ctx = { quests: [q], clockMin: 300, ownedKeepsakeIds: [] };
  return applyQuestEvent(log, event, ctx).completed.map((entry) => entry.stepId);
}

describe('khác mỗi id nơi chốn', () => {
  const place = { ...here, id: 'other' };
  it('không nhận được và không có gợi ý', () => {
    const q = quest([visit]);
    const start = { ...giver, id: 'other' };
    expect(acceptQuest(empty, q, { ...context([q]), place: start })).toEqual({
      ok: false,
      reason: 'wrongPlace',
    });
    expect(questOffersAt([q], empty, start, 'hoa-dao')).toEqual([]);
  });
  const cases: [QuestStep, QuestEvent][] = [
    [visit, { type: 'talk', place }],
    [deliver(bag('box', 1, 1)), { type: 'talk', place }],
    [
      { id: 'photo', type: 'photo', at: here },
      { type: 'photo', place, poseId: 'wave' },
    ],
    [
      { id: 'rest', type: 'do', at: here, action: 'rest' },
      { type: 'do', place, action: 'rest' },
    ],
  ];
  it.each(cases)('không tiến bước %s', (step, event) => {
    expect(completed(step, event)).toEqual([]);
    // Đối chứng: đúng nơi thì xong, để ca trên không đúng vì lý do khác.
    expect(completed(step, { ...event, place: here })).toEqual([step.id]);
  });
});

it.each([
  [329, false],
  [330, true],
  [344, true],
  [345, false],
] as const)('khung giờ tính cả phút lẻ: %i là %s', (clockMin, expected) => {
  expect(isWithinWindow(clockMin, { fromMin: 330, toMin: 345 })).toBe(expected);
});

it('balo đang vượt giới hạn vẫn nhận nhiệm vụ chỉ có hàng cồng kềnh', () => {
  const q = quest([deliver(rack('crate', 1))]);
  const ctx = { ...context([q]), pack: { volumeL: 11, weightKg: 11 } };
  expect(acceptQuest(empty, q, ctx).ok).toBe(true);
});

it('bản trùng id trong danh sách không thay hàng của nhiệm vụ đang nhận', () => {
  const q = quest([deliver(rack('crate', 1))]);
  // Bản cũ vượt 40 kg nên nhận nhầm hoặc cộng thêm đều bị từ chối.
  const stale = quest([deliver(rack('old', 41))]);
  expect(acceptQuest(empty, q, context([stale, q])).ok).toBe(true);
});

describe('tổng thập phân đúng biên', () => {
  const racks = (extra = 0) => [rack('a', 0.02), rack('b', 32.28), rack('c', 7.7 + extra)];
  it('dữ liệu thử thật sự có sai số nhị phân', () => {
    expect(0.1 + 0.2).toBeGreaterThan(0.3);
    expect(0.02 + 32.28 + 7.7).toBeGreaterThan(40);
  });
  it('balo nhận đúng biên, từ chối khi vượt 0,01', () => {
    const q = quest([deliver(bag('a', 0.1, 0.1), bag('b', 0.2, 0.2))]);
    const at = (volumeL: number, weightKg: number) =>
      acceptQuest(empty, q, { ...context([q]), limits: { volumeL, weightKg } });
    expect(at(0.3, 0.3).ok).toBe(true);
    expect(at(0.29, 0.3)).toEqual({ ok: false, reason: 'overVolume' });
    expect(at(0.3, 0.29)).toEqual({ ok: false, reason: 'overWeight' });
  });
  it('giá chở và schema cùng nhận 40 kg, từ chối 40,01 kg', () => {
    const exact = quest([deliver(...racks())]);
    const over = quest([deliver(...racks(0.01))]);
    expect(acceptQuest(empty, exact, context([exact])).ok).toBe(true);
    expect(parseQuests([exact])).toEqual([exact]);
    expect(acceptQuest(empty, over, context([over]))).toEqual({
      ok: false,
      reason: 'overRackWeight',
    });
    expect(() => parseQuests([over])).toThrow('Bulky cargo exceeds solo rack limits');
  });
});

it('sai loại hành động thì không xong dù bước không đòi dáng, món hay giờ', () => {
  const photo: QuestStep = { id: 'photo', type: 'photo', at: here };
  const sleep: QuestStep = { id: 'sleep', type: 'do', at: here, action: 'sleep' };
  expect(completed(photo, { type: 'do', place: here, action: 'sleep' })).toEqual([]);
  expect(completed(sleep, { type: 'photo', place: here, poseId: 'wave' })).toEqual([]);
  expect(completed(sleep, { type: 'talk', place: here })).toEqual([]);
});

it('ngoài giờ thì giao hàng vẫn xong còn ghé thăm có giờ thì chưa', () => {
  const timed = quest([{ ...visit, window: { fromMin: 330, toMin: 345 } }], 'timed');
  const cargo = quest([deliver(bag('box', 1, 1))], 'cargo');
  const quests = [timed, cargo];
  const log: QuestLog = {
    active: quests.map((q) => ({ questId: q.id, stepIndex: 0, damaged: false })),
    doneIds: [],
  };
  const ctx = { quests, clockMin: 300, ownedKeepsakeIds: [] };
  expect(applyQuestEvent(log, { type: 'talk', place: here }, ctx).completed).toEqual([
    { questId: 'cargo', stepId: 'deliver' },
  ]);
});

describe('schema', () => {
  const q = quest([visit]);
  it('nhận hành động ngủ và nơi giao chỉ khác id với người nhờ', () => {
    const sleep = quest([{ id: 'sleep', type: 'do', at: here, action: 'sleep' }]);
    const near = quest([
      { id: 'send', type: 'deliver', to: { ...giver, id: 'next' }, cargo: [bag('box', 1, 1)] },
    ]);
    expect(parseQuests([sleep])).toEqual([sleep]);
    expect(parseQuests([near])).toEqual([near]);
  });
  it.each(['abc-', 'abc_', 'abc def'])('từ chối slug %s', (id) => {
    expect(() => parseQuests([{ ...q, id }])).toThrow(/^Invalid quests:\n0\.id: /);
  });
  // Người viết nội dung chỉ thấy thông báo này, nên lý do phải đọc được.
  it.each<[string, unknown]>([
    ['0.steps.1.id: Duplicate step id', [quest([visit, visit])]],
    ['1.id: Duplicate quest id', [q, q]],
    [
      '0.steps.0.cargo.1.id: Duplicate cargo id',
      [quest([deliver(bag('box', 1, 1), bag('box', 1, 1))])],
    ],
    ['0.seasonIds: Duplicate seasons', [{ ...q, seasonIds: ['hoa-dao', 'hoa-dao'] }]],
    ['0.keepsakeIds: Duplicate keepsakes', [{ ...q, keepsakeIds: ['hat', 'hat'] }]],
    [
      '0.steps.0.mealId: Only eat may specify a meal',
      [quest([{ id: 'rest', type: 'do', at: here, action: 'rest', mealId: 'soup' }])],
    ],
    [
      '0.steps.0.to: Delivery must leave the giver',
      [{ ...quest([deliver(bag('box', 1, 1))]), giver: here }],
    ],
    [
      '0.steps.0.window.toMin: Window must have distinct endpoints',
      [quest([{ ...visit, window: { fromMin: 5, toMin: 5 } }])],
    ],
  ])('báo rõ %s', (line, raw) => {
    expect(() => parseQuests(raw)).toThrow(`Invalid quests:\n${line}`);
  });
  it('mỗi lỗi nằm trên một dòng', () => {
    expect(() => parseQuests([{ ...q, id: 'Bad', rewardVnd: 1_000 }])).toThrow(
      /^Invalid quests:\n0\.id: [^\n]+\n0\.rewardVnd: [^\n]+$/,
    );
  });
});
