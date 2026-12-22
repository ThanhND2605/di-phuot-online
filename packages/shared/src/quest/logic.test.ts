import { expect, it } from 'vitest';
import fc from 'fast-check';
import {
  MAX_ACTIVE_QUESTS,
  questRackLimits,
  createQuestLog,
  isWithinWindow,
  questOffersAt,
  acceptQuest,
  questCargoTotals,
  hasQuestCargo,
  applyQuestEvent,
  recordQuestCrash,
  abandonQuest,
} from './logic.ts';
import type {
  Quest,
  QuestPlace,
  QuestLog,
  QuestStep,
  QuestEvent,
  QuestAcceptContext,
  QuestAcceptReason,
} from './types.ts';
const start: QuestPlace = { kind: 'stop', segmentId: 'road', id: 'start' };
const end: QuestPlace = { kind: 'poi', segmentId: 'road', id: 'end' };
const visit: QuestStep = { id: 'visit', type: 'visit', at: end };
const delivery: QuestStep = {
  id: 'deliver',
  type: 'deliver',
  to: end,
  cargo: [{ id: 'box', size: 'small', volumeL: 2, weightKg: 3 }],
};
const talk: QuestEvent = { type: 'talk', place: end };
function quest(id = 'help', steps: QuestStep[] = [visit]): Quest {
  return { id, giver: start, steps, rewardVnd: 100_000, keepsakeIds: ['scarf', 'hat'] };
}
function log(...ids: string[]): QuestLog {
  return { active: ids.map((questId) => ({ questId, stepIndex: 0, damaged: false })), doneIds: [] };
}
function context(quests: readonly Quest[]): QuestAcceptContext {
  return {
    quests,
    riders: 1,
    place: start,
    seasonId: 'hoa-dao',
    pack: { volumeL: 1, weightKg: 1 },
    limits: { volumeL: 10, weightKg: 10 },
  };
}
function accepted(old: QuestLog, q: Quest, ctx = context([q])): QuestLog {
  const r = acceptQuest(old, q, ctx);
  if (!r.ok) throw new Error(`không nhận được: ${r.reason}`);
  return r.log;
}
function event(
  old: QuestLog,
  quests: readonly Quest[],
  e = talk,
  clockMin = 300,
  ownedKeepsakeIds: readonly string[] = [],
) {
  return applyQuestEvent(old, e, { quests, clockMin, ownedKeepsakeIds });
}
function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
it('giới hạn chính xác ba nhiệm vụ', () => expect(MAX_ACTIVE_QUESTS).toBe(3));
it('sổ mới không chia sẻ mảng giữa hai chuyến', () => {
  const a = createQuestLog(),
    b = createQuestLog();
  expect(a).toEqual({ active: [], doneIds: [] });
  expect(b).toEqual(a);
  expect(a.active).not.toBe(b.active);
  expect(a.doneIds).not.toBe(b.doneIds);
});
it.each([
  [300, 480, 299, false],
  [300, 480, 300, true],
  [300, 480, 479, true],
  [300, 480, 480, false],
  [1200, 120, 1199, false],
  [1200, 120, 1200, true],
  [1200, 120, 1439, true],
  [1200, 120, 0, true],
  [1200, 120, 119, true],
  [1200, 120, 120, false],
  [300, 480, 1740, true],
  [300, 480, 3360, false],
] as const)('khung [%i,%i) tại %i là %s', (fromMin, toMin, clock, expected) => {
  expect(isWithinWindow(clock, freeze({ fromMin, toMin }))).toBe(expected);
});
it('nhận thêm cuối sổ và giữ nguyên tiến độ cũ', () => {
  const q = quest();
  expect(accepted(freeze(log('old')), freeze(q), freeze(context([q])))).toEqual(log('old', q.id));
});
const reasons: QuestAcceptReason[] = [
  'alreadyActive',
  'alreadyDone',
  'wrongPlace',
  'wrongSeason',
  'tooMany',
  'overVolume',
  'overWeight',
  'overRackSlots',
  'overRackWeight',
];
function rejection(indices: readonly number[]) {
  const q = { ...quest('help', [delivery, bulky(1, 1)]), seasonIds: ['hoa-dao' as const] };
  const old = log();
  const ctx = context([q]);
  for (const i of indices) {
    if (i === 0) old.active.push({ questId: q.id, stepIndex: 0, damaged: false });
    if (i === 1) old.doneIds.push(q.id);
    if (i === 2) ctx.place = end;
    if (i === 3) ctx.seasonId = 'hoa-cai';
    if (i === 4) old.active.push(...log('a', 'b', 'c').active);
    if (i === 5) ctx.pack.volumeL = 10;
    if (i === 6) ctx.pack.weightKg = 10;
  }
  // Dựng cả hai lỗi cùng lúc, tránh fixture sau ghi đè lỗi trước.
  if (indices.includes(7) || indices.includes(8)) {
    ctx.quests = [
      q,
      quest('rack', [bulky(indices.includes(7) ? 3 : 1, indices.includes(8) ? 40 : 1)]),
    ];
    old.active.push(...log('rack').active);
  }
  return acceptQuest(freeze(old), freeze(q), freeze(ctx));
}
it.each(reasons.map((reason, i) => [reason, i] as const))('lý do từ chối %s', (reason, i) =>
  expect(rejection([i])).toEqual({ ok: false, reason }),
);
it.each(reasons.slice(0, -1).map((reason, i) => [reason, i] as const))(
  'ưu tiên %s trước lý do kế tiếp',
  (reason, i) => expect(rejection([i, i + 1])).toEqual({ ok: false, reason }),
);
it.each([
  { ...start, kind: 'poi' as const },
  { ...start, segmentId: 'other' },
])('cùng id nhưng khác địa chỉ vẫn sai nơi %s', (place) => {
  const q = quest();
  expect(acceptQuest(log(), q, { ...context([q]), place })).toEqual({
    ok: false,
    reason: 'wrongPlace',
  });
});
it('việc thứ ba được; xong hoặc bỏ thì có chỗ nhận tiếp', () => {
  const qs = ['a', 'b', 'c', 'd'].map((id) => quest(id));
  const c = qs[2],
    d = qs[3];
  if (c === undefined || d === undefined) throw new Error('thiếu fixture');
  const full = accepted(log('a', 'b'), c, context(qs));
  expect(full.active).toHaveLength(3);
  expect(acceptQuest(full, d, context(qs))).toEqual({ ok: false, reason: 'tooMany' });
  expect(accepted(abandonQuest(full, 'a'), d, context(qs)).active).toHaveLength(3);
  expect(accepted(event(full, qs).log, d, context(qs)).active).toHaveLength(1);
});
it.each([0, 10, 11])('không có hàng vẫn nhận dù pack là %i', (load) => {
  const q = quest();
  expect(
    accepted(log(), q, { ...context([q]), pack: { volumeL: load, weightKg: load } }).active,
  ).toHaveLength(1);
});
it('cộng hàng từ khi nhận dù deliver ở bước hai, giải phóng sau giao và bỏ', () => {
  const q = quest('help', [visit, delivery]);
  const ctx = { ...context([q]), pack: { volumeL: 8, weightKg: 7 } };
  const old = accepted(log(), q, ctx);
  expect(questCargoTotals(old, [q])).toEqual({
    pack: { volumeL: 2, weightKg: 3 },
    rack: { slots: 0, weightKg: 0 },
    weightKg: 3,
  });
  expect(hasQuestCargo(old, [q])).toBe(true);
  const next = event(old, [q]).log;
  expect(questCargoTotals(next, [q])).toEqual({
    pack: { volumeL: 2, weightKg: 3 },
    rack: { slots: 0, weightKg: 0 },
    weightKg: 3,
  });
  const done = event(next, [q]).log;
  for (const empty of [done, abandonQuest(old, q.id)]) {
    expect(questCargoTotals(empty, [q])).toEqual({
      pack: { volumeL: 0, weightKg: 0 },
      rack: { slots: 0, weightKg: 0 },
      weightKg: 0,
    });
    expect(hasQuestCargo(empty, [q])).toBe(false);
  }
});
it('hàng giao ở bước hai vẫn bị xét balo lúc nhận và vẫn hỏng khi ngã ở bước một', () => {
  const q = quest('help', [visit, delivery]);
  const ctx = { ...context([q]), pack: { volumeL: 9, weightKg: 1 } };
  expect(acceptQuest(log(), q, ctx)).toEqual({ ok: false, reason: 'overVolume' });
  expect(recordQuestCrash(log(q.id), [q], 'heavy').active[0]?.damaged).toBe(true);
});
it.each(['volumeL', 'weightKg'] as const)('cộng hàng nhiệm vụ khác vào %s', (key) => {
  const a = quest('a', [delivery]),
    b = quest('b', [delivery]);
  const ctx = context([a, b]);
  ctx.pack[key] = key === 'volumeL' ? 7 : 5;
  expect(acceptQuest(log('a'), b, ctx)).toEqual({
    ok: false,
    reason: key === 'volumeL' ? 'overVolume' : 'overWeight',
  });
});
const window = { fromMin: 300, toMin: 480 };
const matching: [QuestStep, QuestEvent][] = [
  [delivery, talk],
  [visit, talk],
  [
    { id: 'photo', type: 'photo', at: end, poseId: 'wave', window },
    { type: 'photo', place: end, poseId: 'wave' },
  ],
  [
    { id: 'eat', type: 'do', at: end, action: 'eat', mealId: 'soup', window },
    { type: 'do', place: end, action: 'eat', mealId: 'soup' },
  ],
  [{ id: 'timed', type: 'visit', at: end, window }, talk],
];
it.each(matching)('hoàn thành đúng bước %s', (step, e) => {
  const q = quest('help', [step]);
  const r = event(freeze(log(q.id)), freeze([q]), freeze(e));
  expect(r.completed).toEqual([{ questId: q.id, stepId: step.id }]);
  expect(r.log).toEqual({ active: [], doneIds: [q.id] });
  expect(r.rewards).toEqual([{ questId: q.id, moneyVnd: 100_000, keepsakeIds: ['scarf', 'hat'] }]);
});
const misses: [QuestStep, QuestEvent, number][] = matching.flatMap(
  ([step, e]) =>
    [
      [step, { ...e, place: start }, 300],
      [step, e.type === 'talk' ? { type: 'photo', place: end, poseId: 'wave' } : talk, 300],
    ] as [QuestStep, QuestEvent, number][],
);
for (const [step, e] of matching) {
  if ('window' in step) misses.push([step, e, 480]);
  if (e.type === 'photo') misses.push([step, { ...e, poseId: 'other' }, 300]);
  if (e.type === 'do') {
    misses.push([step, { ...e, action: 'rest' }, 300]);
    misses.push([step, { ...e, mealId: 'rice' }, 300]);
  }
}
it.each(misses)('không khớp bước %s với %s lúc %i', (step, e, time) => {
  const q = quest('help', [step]),
    old = freeze(log(q.id));
  expect(event(old, freeze([q]), freeze(e), time)).toEqual({
    log: old,
    completed: [],
    rewards: [],
  });
});
it.each(['boat', 'rest', 'sleep'] as const)('hành động %s', (action) => {
  const q = quest('help', [{ id: 'do', type: 'do', at: end, action }]);
  expect(event(log(q.id), [q], { type: 'do', place: end, action }).rewards).toHaveLength(1);
});
it('không yêu cầu dáng hay món thì giá trị bất kỳ đều được', () => {
  for (const [step, e] of [
    [
      { id: 'p', type: 'photo', at: end },
      { type: 'photo', place: end, poseId: 'other' },
    ],
    [
      { id: 'd', type: 'do', at: end, action: 'eat' },
      { type: 'do', place: end, action: 'eat', mealId: 'rice' },
    ],
  ] satisfies [QuestStep, QuestEvent][]) {
    const q = quest('help', [step]);
    expect(event(log(q.id), [q], e).rewards).toHaveLength(1);
  }
});
it('lỡ giờ hôm nay rồi quay lại ngày mai', () => {
  const q = quest('help', [{ ...visit, window }]);
  const r = event(log(q.id), [q], talk, 299);
  expect(r.completed).toEqual([]);
  expect(event(r.log, [q], talk, 1740).rewards).toHaveLength(1);
});
it('bốn visit tuần tự, không làm bước ba trước bước hai', () => {
  const places = [end, start, { ...end, id: 'third' }, { ...end, id: 'fourth' }];
  const q = quest(
    'help',
    places.map((at, i) => ({ id: `step-${i}`, type: 'visit', at })),
  );
  let old = log(q.id);
  for (let i = 0; i < 4; i++) {
    const at = places[i];
    if (at === undefined) throw new Error('thiếu nơi');
    if (i === 1)
      expect(event(old, [q], { type: 'talk', place: { ...end, id: 'third' } }).completed).toEqual(
        [],
      );
    const r = event(old, [q], { type: 'talk', place: at });
    expect(r.completed).toEqual([{ questId: q.id, stepId: `step-${i}` }]);
    expect(r.rewards).toHaveLength(i === 3 ? 1 : 0);
    old = r.log;
  }
});
it('hai visit cùng nơi vẫn cần hai talk, rồi mới do', () => {
  const q = quest('help', [
    visit,
    { ...visit, id: 'second' },
    { id: 'rest', type: 'do', at: end, action: 'rest' },
  ]);
  const a = event(log(q.id), [q]);
  expect(a.log.active[0]?.stepIndex).toBe(1);
  expect(a.rewards).toEqual([]);
  const b = event(a.log, [q]);
  expect(b.log.active[0]?.stepIndex).toBe(2);
  expect(b.rewards).toEqual([]);
  expect(event(b.log, [q], { type: 'do', place: end, action: 'rest' }).rewards).toHaveLength(1);
});
it('một event đẩy nhiều nhiệm vụ theo thứ tự active, chia kỷ vật một lần', () => {
  const a = quest('a'),
    b = quest('b');
  const r = event(log('b', 'a'), [a, b]);
  expect(r.completed).toEqual([
    { questId: 'b', stepId: 'visit' },
    { questId: 'a', stepId: 'visit' },
  ]);
  expect(r.rewards).toEqual([
    { questId: 'b', moneyVnd: 100_000, keepsakeIds: ['scarf', 'hat'] },
    { questId: 'a', moneyVnd: 100_000, keepsakeIds: [] },
  ]);
  expect(r.log.doneIds).toEqual(['b', 'a']);
  expect(event(r.log, [a, b]).rewards).toEqual([]);
});
it.each([[], ['scarf'], ['scarf', 'hat']].map((owned) => [owned] as const))(
  'chỉ phát kỷ vật chưa sở hữu %s',
  (owned) => {
    const q = quest();
    const r = event(log(q.id), [q], talk, 300, owned);
    expect(r.rewards).toEqual([
      {
        questId: q.id,
        moneyVnd: 100_000,
        keepsakeIds: ['scarf', 'hat'].filter((id) => !owned.includes(id)),
      },
    ]);
    expect(acceptQuest(r.log, q, context([q]))).toEqual({ ok: false, reason: 'alreadyDone' });
    const fresh = accepted(createQuestLog(), q);
    expect(event(fresh, [q], talk, 300, ['scarf', 'hat']).rewards).toEqual([
      { questId: q.id, moneyVnd: 100_000, keepsakeIds: [] },
    ]);
  },
);
it.each(['light', 'scrape', 'heavy'] as const)(
  'ngã %s chỉ giảm tiền khi nặng và đang chở',
  (tier) => {
    const a = quest('a', [delivery]),
      b = quest('b');
    const old = freeze(log('a', 'b'));
    const qs = freeze([a, b]);
    const hit = recordQuestCrash(old, qs, tier);
    const twice = recordQuestCrash(freeze(hit), qs, tier);
    expect(twice.active.map((p) => p.damaged)).toEqual([tier === 'heavy', false]);
    const r = event(twice, qs);
    expect(r.rewards).toEqual([
      {
        questId: 'a',
        moneyVnd: tier === 'heavy' ? 50_000 : 100_000,
        keepsakeIds: ['scarf', 'hat'],
      },
      { questId: 'b', moneyVnd: 100_000, keepsakeIds: [] },
    ]);
  },
);
it('hư hại giữ sau giao; ngã sau giao không làm hỏng; bỏ và nhận lại làm mới', () => {
  const q = quest('help', [delivery, visit]);
  const qs = [q];
  const old = log(q.id);
  const delivered = event(old, qs).log;
  expect(recordQuestCrash(delivered, qs, 'heavy')).toEqual(delivered);
  const damaged = recordQuestCrash(old, qs, 'heavy');
  const next = event(damaged, qs).log;
  expect(event(next, qs).rewards[0]?.moneyVnd).toBe(50_000);
  const abandoned = abandonQuest(freeze(damaged), q.id);
  expect(abandoned).toEqual(log());
  expect(accepted(abandoned, q)).toEqual(log(q.id));
  expect(abandonQuest(freeze(old), 'unknown')).toEqual(old);
});
it('gợi ý lọc nơi, mùa, active, done; giữ thứ tự kể cả khi đã đủ ba', () => {
  const qs = [
    quest('first'),
    quest('active'),
    quest('done'),
    { ...quest('elsewhere'), giver: end },
    { ...quest('winter'), seasonIds: ['hoa-cai' as const] },
    quest('last'),
  ];
  const old = log('active', 'unknown-a', 'unknown-b');
  old.doneIds = ['done'];
  expect(questOffersAt(freeze(qs), freeze(old), freeze(start), 'hoa-dao').map((q) => q.id)).toEqual(
    ['first', 'last'],
  );
});
it('save cũ: id lạ và bước vượt vẫn giữ nhưng không tính hàng, event hay hư hại', () => {
  const q = quest('help', [delivery]);
  const old = freeze({
    active: [
      { questId: 'unknown', stepIndex: 0, damaged: false },
      { questId: q.id, stepIndex: 1, damaged: false },
    ],
    doneIds: [],
  });
  expect(questCargoTotals(old, freeze([q]))).toEqual({
    pack: { volumeL: 0, weightKg: 0 },
    rack: { slots: 0, weightKg: 0 },
    weightKg: 0,
  });
  expect(hasQuestCargo(old, [q])).toBe(false);
  expect(event(old, [q])).toEqual({ log: old, completed: [], rewards: [] });
  expect(recordQuestCrash(old, [q], 'heavy')).toEqual(old);
  expect(abandonQuest(old, 'unknown')).toEqual({ active: [old.active[1]], doneIds: [] });
  const full = {
    ...old,
    active: [...old.active, { questId: 'third', stepIndex: 0, damaged: false }],
  };
  const other = quest('other');
  expect(acceptQuest(full, other, context([q, other]))).toEqual({ ok: false, reason: 'tooMany' });
});
// Sinh nơi và sự kiện từ fixture để chuỗi ngẫu nhiên có xác suất hoàn thành đáng kể.
const fleet = [
  quest('a', [delivery]),
  quest('b', [visit]),
  quest('c', [{ id: 'p', type: 'photo', at: end }]),
  quest('d', [{ id: 'd', type: 'do', at: end, action: 'rest' }]),
  quest('e', [visit, { ...visit, id: 'again' }]),
  { ...quest('f', [bulky(1, 10)]), rewardVnd: 75_000 },
  quest('g', [
    delivery,
    bulky(1, 5),
    { ...delivery, id: 'last', cargo: [{ id: 'last', size: 'small', volumeL: 1, weightKg: 1 }] },
  ]),
];
const operation = fc.record({
  kind: fc.constantFrom('accept', 'talk', 'photo', 'do', 'crash', 'abandon'),
  index: fc.integer({ min: 0, max: 6 }),
});
function simulate(
  ops: { kind: string; index: number }[],
  riders: 1 | 2,
): { count: number; bulkyCount: number } {
  let old = createQuestLog();
  const owned = new Set<string>(),
    paid = new Set<string>();
  let count = 0,
    bulkyCount = 0;
  const ctx = { ...context(fleet), riders, limits: { volumeL: 5, weightKg: 5 } };
  for (const op of ops) {
    const q = fleet[op.index];
    if (q === undefined) throw new Error('thiếu nhiệm vụ');
    freeze(old);
    if (op.kind === 'accept') {
      const r = acceptQuest(old, freeze(q), freeze(ctx));
      if (r.ok) old = r.log;
    } else if (op.kind === 'crash') old = recordQuestCrash(old, freeze(fleet), 'heavy');
    else if (op.kind === 'abandon') old = abandonQuest(old, q.id);
    else {
      const e: QuestEvent =
        op.kind === 'talk'
          ? talk
          : op.kind === 'photo'
            ? { type: 'photo', place: end, poseId: 'wave' }
            : { type: 'do', place: end, action: 'rest' };
      const r = event(old, freeze(fleet), freeze(e), 300, [...owned]);
      old = r.log;
      for (const reward of r.rewards) {
        expect(paid.has(reward.questId)).toBe(false);
        paid.add(reward.questId);
        count++;
        const source = fleet.find((q) => q.id === reward.questId);
        if (!source) throw new Error('thiếu nguồn thưởng');
        expect([source.rewardVnd, Math.ceil(source.rewardVnd / 2 / 1000) * 1000]).toContain(
          reward.moneyVnd,
        );
        if (
          source.steps.some((s) => s.type === 'deliver' && s.cargo.some((c) => c.size === 'bulky'))
        )
          bulkyCount++;
        for (const id of reward.keepsakeIds) {
          expect(owned.has(id)).toBe(false);
          owned.add(id);
        }
      }
    }
    const ids = old.active.map((p) => p.questId);
    expect(ids.length).toBeLessThanOrEqual(3);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(old.doneIds).not.toContain(id);
    const totals = questCargoTotals(freeze(old), freeze(fleet));
    expect(totals.pack.volumeL + ctx.pack.volumeL).toBeLessThanOrEqual(5);
    expect(totals.pack.weightKg + ctx.pack.weightKg).toBeLessThanOrEqual(5);
    expect(totals.rack.slots).toBeLessThanOrEqual(questRackLimits(riders).slots);
    expect(totals.rack.weightKg).toBeLessThanOrEqual(questRackLimits(riders).weightKg);
    expect(totals.weightKg).toBe(totals.pack.weightKg + totals.rack.weightKg);
    expect(hasQuestCargo(old, fleet)).toBe(totals.weightKg > 0);
  }
  return { count, bulkyCount };
}
it('property: chuỗi thao tác giữ sức chứa, tiến độ và thưởng duy nhất', () => {
  fc.assert(
    fc.property(
      fc.array(operation, { minLength: 80, maxLength: 200 }),
      fc.constantFrom<1 | 2>(1, 2),
      (ops, riders) => {
        simulate(ops, riders);
      },
    ),
    { numRuns: 100 },
  );
});
it('seed cố định thực sự sinh ra nhiệm vụ hoàn thành', () => {
  let completed = 0,
    bulkyCompleted = 0;
  fc.assert(
    fc.property(
      fc.array(operation, { minLength: 100, maxLength: 150 }),
      fc.constantFrom<1 | 2>(1, 2),
      (ops, riders) => {
        const result = simulate(ops, riders);
        completed += result.count;
        bulkyCompleted += result.bulkyCount;
      },
    ),
    { seed: 3401, numRuns: 30 },
  );
  expect(completed).toBeGreaterThan(0);
  expect(bulkyCompleted).toBeGreaterThan(0);
});

// Địa chỉ có ba thành phần; không được so riêng id khi lọc hay tiến bước.
it.each([
  { ...end, kind: 'stop' as const },
  { ...end, segmentId: 'other' },
])('event đúng id nhưng khác nơi không tiến bước %s', (place) => {
  const q = quest();
  const old = freeze(log(q.id));
  expect(event(old, freeze([q]), freeze({ type: 'talk', place }))).toEqual({
    log: old,
    completed: [],
    rewards: [],
  });
});
it.each([
  { ...start, kind: 'poi' as const },
  { ...start, segmentId: 'other' },
])('gợi ý so đủ địa chỉ %s', (place) => {
  expect(questOffersAt(freeze([quest()]), freeze(log()), freeze(place), 'hoa-dao')).toEqual([]);
});

function bulky(slots: number, weightKg: number): QuestStep {
  return {
    id: 'bulky',
    type: 'deliver',
    to: end,
    cargo: [{ id: 'crate', size: 'bulky', slots, weightKg }],
  };
}
it.each([1, 2] as const)('giá chở cho %i người', (riders) => {
  expect(questRackLimits(riders)).toEqual(
    riders === 1 ? { slots: 3, weightKg: 40 } : { slots: 1, weightKg: 15 },
  );
});
// Tách từng chiều để lỗi cân không che lỗi chỗ và ngược lại.
it.each([1, 2] as const)('biên chỗ và cân cho %i người', (riders) => {
  const limits = riders === 1 ? { slots: 3, weightKg: 40 } : { slots: 1, weightKg: 15 };
  for (const key of ['slots', 'weightKg'] as const) {
    for (const excess of [0, 1]) {
      const cargo = { slots: 1, weightKg: 1, [key]: limits[key] + excess };
      // Vượt ba chỗ phải cộng từ nhiệm vụ khác để mỗi fixture vẫn hợp schema.
      const split = cargo.slots > 3 || cargo.weightKg > 40;
      const a = quest('a', [bulky(1, 1)]);
      const b = quest('b', [
        bulky(
          cargo.slots - (cargo.slots > 3 ? 1 : 0),
          cargo.weightKg - (cargo.weightKg > 40 ? 1 : 0),
        ),
      ]);
      const ctx = { ...context([a, b]), riders };
      const old = split ? log('a') : log();
      const result = acceptQuest(old, b, ctx);
      if (excess)
        expect(result).toEqual({
          ok: false,
          reason: key === 'slots' ? 'overRackSlots' : 'overRackWeight',
        });
      else {
        if (!result.ok) throw new Error(result.reason);
        expect(result.log.active).toHaveLength(split ? 2 : 1);
      }
    }
  }
});
it('hai chỗ chỉ nhận khi đi một mình; balo đầy không cản bulky', () => {
  const q = quest('rack', [bulky(2, 10)]);
  const ctx = { ...context([q]), pack: { volumeL: 10, weightKg: 10 } };
  expect(accepted(log(), q, ctx)).toEqual(log(q.id));
  expect(acceptQuest(log(), q, { ...ctx, riders: 2 })).toEqual({
    ok: false,
    reason: 'overRackSlots',
  });
});
it.each([1, 2] as const)(
  'giá đầy/vượt sau ghép đôi vẫn nhận small và không hàng (%i)',
  (riders) => {
    const a = quest('a', [bulky(3, 40)]),
      b = quest('b', [delivery]),
      c = quest('c'),
      d = quest('d', [bulky(1, 1)]);
    const qs = [a, b, c, d],
      ctx = { ...context(qs), riders };
    const old = freeze(accepted(log(), a, context(qs)));
    expect(accepted(old, b, ctx)).toEqual(log('a', 'b'));
    expect(accepted(old, c, ctx)).toEqual(log('a', 'c'));
    expect(acceptQuest(old, d, ctx)).toEqual({ ok: false, reason: 'overRackSlots' });
    expect(old).toEqual(log('a'));
    expect(questCargoTotals(old, qs)).toEqual({
      pack: { volumeL: 0, weightKg: 0 },
      rack: { slots: 3, weightKg: 40 },
      weightKg: 40,
    });
  },
);
it('bulky ở bước sau vẫn xét lúc nhận và hỏng khi ngã sớm', () => {
  const q = quest('later', [visit, bulky(2, 10)]);
  expect(acceptQuest(log(), q, { ...context([q]), riders: 2 })).toEqual({
    ok: false,
    reason: 'overRackSlots',
  });
  expect(recordQuestCrash(log(q.id), [q], 'heavy').active[0]?.damaged).toBe(true);
});
it('nhiều deliver trộn hàng: nhận, giao một phần, ngã, giao hết và bỏ', () => {
  const q = {
    ...quest('mixed', [
      {
        id: 'first',
        type: 'deliver',
        to: end,
        cargo: [
          { id: 's1', size: 'small', volumeL: 2, weightKg: 3 },
          { id: 'b1', size: 'bulky', slots: 1, weightKg: 10 },
        ],
      },
      {
        id: 'second',
        type: 'deliver',
        to: end,
        cargo: [
          { id: 's2', size: 'small', volumeL: 1, weightKg: 2 },
          { id: 'b2', size: 'bulky', slots: 2, weightKg: 15 },
        ],
      },
      visit,
    ]),
    rewardVnd: 75_000,
  };
  const qs = [q],
    initial = accepted(log(), q);
  expect(questCargoTotals(initial, qs)).toEqual({
    pack: { volumeL: 3, weightKg: 5 },
    rack: { slots: 3, weightKg: 25 },
    weightKg: 30,
  });
  expect(hasQuestCargo(initial, qs)).toBe(true);
  const partial = event(initial, qs).log;
  expect(questCargoTotals(partial, qs)).toEqual({
    pack: { volumeL: 1, weightKg: 2 },
    rack: { slots: 2, weightKg: 15 },
    weightKg: 17,
  });
  expect(hasQuestCargo(partial, qs)).toBe(true);
  const hit = recordQuestCrash(recordQuestCrash(partial, qs, 'heavy'), qs, 'heavy');
  expect(hit.active[0]?.damaged).toBe(true);
  const empty = event(partial, qs).log;
  for (const state of [empty, abandonQuest(initial, q.id)]) {
    expect(questCargoTotals(state, qs)).toEqual({
      pack: { volumeL: 0, weightKg: 0 },
      rack: { slots: 0, weightKg: 0 },
      weightKg: 0,
    });
    expect(hasQuestCargo(state, qs)).toBe(false);
  }
  expect(recordQuestCrash(empty, qs, 'heavy')).toEqual(empty);
  expect(event(event(hit, qs).log, qs).rewards[0]?.moneyVnd).toBe(38_000);
});
it('chỉ chở bulky cũng hỏng và làm tròn 75 nghìn lên 38 nghìn', () => {
  const q = { ...quest('bulky', [bulky(1, 10)]), rewardVnd: 75_000 };
  const hit = recordQuestCrash(log(q.id), [q], 'heavy');
  expect(hit.active[0]?.damaged).toBe(true);
  expect(event(hit, [q]).rewards[0]?.moneyVnd).toBe(38_000);
});
