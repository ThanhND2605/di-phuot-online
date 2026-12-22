import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  applyQuestEvent,
  questMapMarks,
  questTalksAt,
  type Quest,
  type QuestLog,
  type QuestPlace,
  type QuestStep,
} from '@phuot/shared';

// Node provides structuredClone; shared's ES2022 lib omits its global type.
const { structuredClone } = globalThis as typeof globalThis & {
  structuredClone: <T>(value: T) => T;
};

const a: QuestPlace = { kind: 'stop', segmentId: 'road', id: 'a' };
const b: QuestPlace = { ...a, id: 'b' };
const c: QuestPlace = { ...a, id: 'c' };
const empty: QuestLog = { active: [], doneIds: [] };
const visit = (at: QuestPlace, id = 'visit'): Extract<QuestStep, { type: 'visit' }> => ({
  id,
  type: 'visit',
  at,
});
const quest = (id: string, giver = a, steps: QuestStep[] = [visit(b)]): Quest => ({
  id,
  giver,
  steps,
  rewardVnd: 60_000,
  keepsakeIds: [],
});
const log = (...ids: string[]): QuestLog => ({
  active: ids.map((questId) => ({ questId, stepIndex: 0, damaged: false })),
  doneIds: [],
});
const mark = (place: QuestPlace, kind: 'target' | 'offer', ...questIds: string[]) => ({
  place,
  kind,
  questIds,
});

describe('T34 N5 quest map marks', () => {
  it('groups offers in quest encounter order', () => {
    expect(
      questMapMarks([quest('first', b), quest('second'), quest('third', b)], empty, 'hoa-dao'),
    ).toEqual([mark(b, 'offer', 'first', 'third'), mark(a, 'offer', 'second')]);
  });
  it('filters seasonal offers but keeps accepted targets across seasons', () => {
    const q: Quest = { ...quest('seasonal'), seasonIds: ['tam-giac-mach'] };
    expect(questMapMarks([q], empty, 'hoa-dao')).toEqual([]);
    expect(questMapMarks([q], empty, 'tam-giac-mach')).toEqual([mark(a, 'offer', q.id)]);
    expect(questMapMarks([q], log(q.id), 'hoa-dao')).toEqual([mark(b, 'target', q.id)]);
  });
  it('moves the current target and removes all marks on completion', () => {
    const q = quest('chain', a, [visit(b), visit(c, 'last')]);
    expect(questMapMarks([q], log(q.id), 'hoa-dao')).toEqual([mark(b, 'target', q.id)]);
    const advanced = log(q.id);
    advanced.active[0] = { questId: q.id, stepIndex: 1, damaged: false };
    expect(questMapMarks([q], advanced, 'hoa-dao')).toEqual([mark(c, 'target', q.id)]);
    expect(questMapMarks([q], { active: [], doneIds: [q.id] }, 'hoa-dao')).toEqual([]);
  });
  it.each<QuestStep>([
    { id: 'delivery', type: 'deliver', to: b, cargo: [] },
    { id: 'photo', type: 'photo', at: b },
    visit(b),
    { id: 'rest', type: 'do', at: b, action: 'rest' },
  ])('uses the destination of $type', (step) => {
    expect(questMapMarks([quest('q', a, [step])], log('q'), 'hoa-dao')).toEqual([
      mark(b, 'target', 'q'),
    ]);
  });
  it('prioritizes targets, groups their ids in active order, then orders offers', () => {
    const qs = [
      quest('offer-b', b),
      quest('one'),
      quest('offer-c', c),
      quest('two'),
      quest('offer-a'),
    ];
    expect(questMapMarks(qs, log('two', 'one'), 'hoa-dao')).toEqual([
      mark(b, 'target', 'two', 'one'),
      mark(c, 'offer', 'offer-c'),
      mark(a, 'offer', 'offer-a'),
    ]);
  });
  it('distinguishes both segment and place kind with the same id', () => {
    const otherSegment: QuestPlace = { ...a, segmentId: 'branch' };
    const poi: QuestPlace = { ...a, kind: 'poi' };
    expect(
      questMapMarks(
        [quest('a'), quest('segment', otherSegment), quest('poi', poi)],
        empty,
        'hoa-dao',
      ),
    ).toEqual([
      mark(a, 'offer', 'a'),
      mark(otherSegment, 'offer', 'segment'),
      mark(poi, 'offer', 'poi'),
    ]);
  });
  it('ignores unknown and out-of-range progress without mutating inputs', () => {
    const qs = [quest('valid'), quest('beyond'), quest('negative')];
    const state = log('unknown', 'beyond', 'negative', 'valid');
    state.active[1] = { questId: 'beyond', stepIndex: 1, damaged: false };
    state.active[2] = { questId: 'negative', stepIndex: -1, damaged: false };
    const before = structuredClone({ qs, state, place: b });
    expect(questMapMarks(qs, state, 'hoa-dao')).toEqual([mark(b, 'target', 'valid')]);
    expect(questTalksAt(qs, state, b, 720)).toEqual([{ questId: 'valid', stepId: 'visit' }]);
    expect({ qs, state, place: b }).toEqual(before);
  });
  it('keeps targets visible outside the step window', () => {
    const q = quest('timed', a, [{ ...visit(b), window: { fromMin: 300, toMin: 480 } }]);
    expect(questTalksAt([q], log(q.id), b, 720)).toEqual([]);
    expect(questMapMarks([q], log(q.id), 'hoa-dao')).toEqual([mark(b, 'target', q.id)]);
  });
});

describe('T34 N5 talk candidates', () => {
  const qs = [
    quest('deliver', a, [{ id: 'delivery', type: 'deliver', to: b, cargo: [] }]),
    quest('visit', a, [visit(b)]),
    quest('photo', a, [{ id: 'photo', type: 'photo', at: b }]),
    quest('do', a, [{ id: 'eat', type: 'do', at: b, action: 'eat' }]),
  ];
  it('returns only delivery and visit, in active order, at the exact place', () => {
    const state = log('photo', 'visit', 'do', 'deliver');
    expect(questTalksAt(qs, state, b, 720)).toEqual([
      { questId: 'visit', stepId: 'visit' },
      { questId: 'deliver', stepId: 'delivery' },
    ]);
    for (const place of [a, { ...b, segmentId: 'branch' }, { ...b, kind: 'poi' as const }]) {
      expect(questTalksAt(qs, state, place, 720)).toEqual([]);
    }
  });
  it.each([
    [299, false],
    [300, true],
    [479, true],
    [480, false],
    [720, false],
  ] as const)('respects visit window at minute %s', (clockMin, matches) => {
    const q = quest('timed', a, [{ ...visit(b), window: { fromMin: 300, toMin: 480 } }]);
    expect(questTalksAt([q], log(q.id), b, clockMin)).toEqual(
      matches ? [{ questId: q.id, stepId: 'visit' }] : [],
    );
  });
  it('matches talk event completions and produces unique map places for generated valid logs', () => {
    const placeArb = fc.record({
      kind: fc.constantFrom('stop' as const, 'poi' as const),
      segmentId: fc.constantFrom('road', 'branch'),
      id: fc.constantFrom('a', 'b', 'c'),
    });
    const stepArb: fc.Arbitrary<QuestStep> = fc
      .tuple(
        placeArb,
        fc.constantFrom('deliver', 'visit', 'photo', 'do'),
        fc.option(
          fc.record({
            fromMin: fc.integer({ min: 0, max: 1439 }),
            toMin: fc.integer({ min: 0, max: 1439 }),
          }),
          { nil: undefined },
        ),
      )
      .map(([place, type, window]) => {
        if (type === 'deliver') return { id: 'step', type, to: place, cargo: [] };
        if (type === 'do') return { id: 'step', type, at: place, action: 'rest', window };
        return { id: 'step', type, at: place, window };
      });
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            giver: placeArb,
            steps: fc.array(stepArb, { minLength: 1, maxLength: 4 }),
            status: fc.constantFrom('active', 'done', 'offer'),
            index: fc.nat(),
            damaged: fc.boolean(),
          }),
          { maxLength: 3 },
        ),
        placeArb,
        fc.integer({ min: 0, max: 4320 }),
        (entries, place, clockMin) => {
          const quests = entries.map((entry, i) => quest(`q${i}`, entry.giver, entry.steps));
          const state: QuestLog = { active: [], doneIds: [] };
          entries.forEach((entry, i) => {
            if (entry.status === 'active')
              state.active.unshift({
                questId: `q${i}`,
                stepIndex: entry.index % entry.steps.length,
                damaged: entry.damaged,
              });
            else if (entry.status === 'done') state.doneIds.push(`q${i}`);
          });
          const before = structuredClone({ quests, state, place });
          expect(questTalksAt(quests, state, place, clockMin)).toEqual(
            applyQuestEvent(
              state,
              { type: 'talk', place },
              { quests, clockMin, ownedKeepsakeIds: [] },
            ).completed,
          );
          const marks = questMapMarks(quests, state, 'hoa-dao');
          const keys = marks.map(({ place }: { place: QuestPlace }) =>
            JSON.stringify([place.kind, place.segmentId, place.id]),
          );
          expect(new Set(keys).size).toBe(keys.length);
          expect({ quests, state, place }).toEqual(before);
        },
      ),
    );
  });
});
