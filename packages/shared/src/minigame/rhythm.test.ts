import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

interface RhythmNote {
  readonly atMs: number;
  readonly lane: number;
}
type RhythmJudgement = 'hit' | 'miss';
interface RhythmTiming {
  readonly windowMs: number;
  readonly spoilMs: number;
}
interface RhythmState extends RhythmTiming {
  readonly notes: readonly RhythmNote[];
  readonly judged: readonly RhythmJudgement[];
}
interface RhythmModule {
  createRhythm(options: { notes: readonly RhythmNote[] } & RhythmTiming): RhythmState;
  advanceRhythm(state: RhythmState, elapsedMs: number): RhythmState;
  pressRhythm(state: RhythmState, lane: number, elapsedMs: number): RhythmState;
  rhythmDone(state: RhythmState): boolean;
  countHits(judged: readonly RhythmJudgement[]): number;
  bestStreak(judged: readonly RhythmJudgement[]): number;
}

// tại sao: đường dẫn nằm trong biến để typecheck vẫn chạy được khi rhythm.ts chưa có.
const modulePath = './rhythm.ts';
let loadError: unknown;
const mod = (await import(modulePath).catch((error: unknown) => {
  loadError = error;
  return {};
})) as Partial<RhythmModule>;

function need<K extends keyof RhythmModule>(name: K): RhythmModule[K] {
  const value = mod[name];
  if (value === undefined) {
    throw new Error(`rhythm.ts does not export ${name}: ${String(loadError)}`);
  }
  return value as RhythmModule[K];
}

const createRhythm: RhythmModule['createRhythm'] = (options) => need('createRhythm')(options);
const advanceRhythm: RhythmModule['advanceRhythm'] = (state, at) =>
  need('advanceRhythm')(state, at);
const pressRhythm: RhythmModule['pressRhythm'] = (state, lane, at) =>
  need('pressRhythm')(state, lane, at);
const rhythmDone: RhythmModule['rhythmDone'] = (state) => need('rhythmDone')(state);

const TIMING: RhythmTiming = { windowMs: 100, spoilMs: 200 };
// Nốt 1 cách nốt 0 đúng mức tối thiểu 2*100 + 200.
const NOTES: readonly RhythmNote[] = [
  { atMs: 1000, lane: 0 },
  { atMs: 1400, lane: 1 },
  { atMs: 2400, lane: 2 },
];
const create = () => createRhythm({ notes: NOTES, ...TIMING });

/** Danh sách nốt hợp lệ bất kỳ cùng cửa sổ chấm; khoảng cách có thể sát mức tối thiểu. */
const songArb = fc
  .record({
    windowMs: fc.integer({ min: 1, max: 400 }),
    spoilMs: fc.integer({ min: 1, max: 400 }),
    first: fc.integer({ min: 0, max: 1000 }),
    rest: fc.array(
      fc.record({ extra: fc.integer({ min: 0, max: 900 }), lane: fc.nat({ max: 3 }) }),
      { maxLength: 12 },
    ),
  })
  .map(({ windowMs, spoilMs, first, rest }) => {
    let atMs = windowMs + spoilMs + first;
    const notes: RhythmNote[] = [{ atMs, lane: 0 }];
    for (const { extra, lane } of rest) {
      atMs += 2 * windowMs + spoilMs + extra;
      notes.push({ atMs, lane });
    }
    return { notes, windowMs, spoilMs };
  });

describe('createRhythm', () => {
  it('keeps the notes and timing and starts with nothing judged', () => {
    const start = create();
    expect(start).toEqual({ notes: NOTES, windowMs: 100, spoilMs: 200, judged: [] });
    expect(rhythmDone(start)).toBe(false);
  });

  it('accepts the tightest first note and gap, but not one millisecond less', () => {
    const at = (first: number, second: number) => () =>
      createRhythm({
        notes: [
          { atMs: first, lane: 0 },
          { atMs: second, lane: 0 },
        ],
        ...TIMING,
      });
    expect(at(300, 700)().judged).toEqual([]);
    expect(at(299, 699)).toThrow(RangeError);
    expect(at(300, 699)).toThrow(RangeError);
  });

  it('accepts a zero spoil zone', () => {
    const notes = [{ atMs: 100, lane: 0 }];
    expect(createRhythm({ notes, windowMs: 100, spoilMs: 0 }).judged).toEqual([]);
  });

  it.each([
    ['no notes', []],
    ['NaN time', [{ atMs: Number.NaN, lane: 0 }]],
    ['infinite time', [{ atMs: Infinity, lane: 0 }]],
    ['negative time', [{ atMs: -1000, lane: 0 }]],
    ['NaN lane', [{ atMs: 1000, lane: Number.NaN }]],
    ['infinite lane', [{ atMs: 1000, lane: Infinity }]],
    ['negative lane', [{ atMs: 1000, lane: -1 }]],
    ['fractional lane', [{ atMs: 1000, lane: 0.5 }]],
    [
      'bad lane on a later note',
      [
        { atMs: 1000, lane: 0 },
        { atMs: 2000, lane: -1 },
      ],
    ],
    [
      'notes out of order',
      [
        { atMs: 2000, lane: 0 },
        { atMs: 1000, lane: 0 },
      ],
    ],
  ] as const)('rejects %s', (_, notes) => {
    expect(() => createRhythm({ notes, ...TIMING })).toThrow(RangeError);
  });

  it.each([
    [0, 200],
    [-1, 200],
    [100, -1],
  ])('rejects windowMs=%s spoilMs=%s', (windowMs, spoilMs) => {
    expect(() => createRhythm({ notes: NOTES, windowMs, spoilMs })).toThrow(RangeError);
  });
});

describe('advanceRhythm', () => {
  it('returns the same object up to and including the late edge, then misses', () => {
    const start = create();
    for (const at of [0, 1000, 1100]) expect(advanceRhythm(start, at)).toBe(start);
    expect(advanceRhythm(start, 1101).judged).toEqual(['miss']);
  });

  it('misses several notes in one step and stops at the first note still open', () => {
    expect(advanceRhythm(create(), 1501).judged).toEqual(['miss', 'miss']);
    expect(advanceRhythm(create(), 2500).judged).toEqual(['miss', 'miss']);
    const done = advanceRhythm(create(), 2501);
    expect(done.judged).toEqual(['miss', 'miss', 'miss']);
    expect(rhythmDone(done)).toBe(true);
    expect(advanceRhythm(done, 9999)).toBe(done);
  });

  it.each([-1, Number.NaN, Infinity])('rejects elapsed time %s', (elapsedMs) => {
    expect(() => advanceRhythm(create(), elapsedMs)).toThrow(RangeError);
  });
});

describe('pressRhythm', () => {
  it.each([
    [900, ['hit']],
    [1000, ['hit']],
    [1100, ['hit']],
    [899, ['miss']],
    [700, ['miss']],
  ] as const)('judges a right-lane press at %i ms as %j', (at, judged) => {
    expect(pressRhythm(create(), 0, at).judged).toEqual(judged);
  });

  it.each([0, 699])('ignores a press at %i ms, before the spoil zone', (at) => {
    const start = create();
    expect(pressRhythm(start, 0, at)).toBe(start);
  });

  it.each([900, 1000, 1100])('misses on the wrong lane at %i ms', (at) => {
    expect(pressRhythm(create(), 1, at).judged).toEqual(['miss']);
  });

  it('spoils an early note whatever the lane, and it cannot be won back', () => {
    const spoiled = pressRhythm(create(), 3, 800);
    expect(spoiled.judged).toEqual(['miss']);
    // 1000 ms là đúng lúc nốt 0, nhưng nốt đang chờ giờ là nốt 1 (vùng phạt bắt đầu từ 1100).
    expect(pressRhythm(spoiled, 0, 1000)).toBe(spoiled);
  });

  it('first misses overdue notes, then judges the same press against the next one', () => {
    expect(pressRhythm(create(), 1, 1400).judged).toEqual(['miss', 'hit']);
    expect(pressRhythm(create(), 1, 1101).judged).toEqual(['miss', 'miss']);
    expect(pressRhythm(create(), 2, 1501).judged).toEqual(['miss', 'miss']);
  });

  it('judges one note per press and finishes with the last note', () => {
    let state = pressRhythm(create(), 0, 1050);
    expect(state.judged).toEqual(['hit']);
    state = pressRhythm(state, 0, 1400);
    expect(state.judged).toEqual(['hit', 'miss']);
    expect(rhythmDone(state)).toBe(false);
    state = pressRhythm(state, 2, 2400);
    expect(state.judged).toEqual(['hit', 'miss', 'hit']);
    expect(rhythmDone(state)).toBe(true);
    expect(pressRhythm(state, 2, 2400)).toBe(state);
    expect(pressRhythm(state, 2, 9999)).toBe(state);
  });

  it.each([-1, Number.NaN, Infinity])('rejects elapsed time %s', (elapsedMs) => {
    expect(() => pressRhythm(create(), 0, elapsedMs)).toThrow(RangeError);
  });

  it.each([-1, 0.5, Number.NaN, Infinity])('rejects lane %s', (lane) => {
    expect(() => pressRhythm(create(), lane, 1000)).toThrow(RangeError);
  });

  it('does not mutate earlier states', () => {
    const start = create();
    const before = JSON.stringify(start);
    pressRhythm(start, 0, 1000);
    advanceRhythm(start, 9999);
    expect(JSON.stringify(start)).toBe(before);
  });
});

describe('rhythm properties', () => {
  it('gives no hit at all to mashing every spoilMs or faster', () => {
    const mashing = songArb.chain((song) =>
      fc.record({
        song: fc.constant(song),
        stepMs: fc.oneof(
          fc.constant(song.spoilMs),
          fc.integer({ min: Math.ceil(song.spoilMs / 4), max: song.spoilMs }),
        ),
      }),
    );
    fc.assert(
      fc.property(mashing, ({ song, stepMs }) => {
        let state = createRhythm(song);
        const endMs = song.notes.at(-1)!.atMs + song.windowMs + stepMs;
        for (let at = 0; at <= endMs; at += stepMs) {
          // Bấm đúng lane của nốt đang chờ: trường hợp có lợi nhất cho người bấm loạn.
          const lane = song.notes[state.judged.length]?.lane ?? 0;
          state = pressRhythm(state, lane, at);
        }
        expect(state.judged).toEqual(song.notes.map(() => 'miss'));
      }),
    );
  });

  it('gives every note to a player who is always inside the window', () => {
    fc.assert(
      fc.property(songArb, fc.double({ min: -1, max: 1, noNaN: true }), (song, offset) => {
        const shift = Math.trunc(offset * song.windowMs);
        const state = song.notes.reduce(
          (next, note) => pressRhythm(next, note.lane, note.atMs + shift),
          createRhythm(song),
        );
        expect(state.judged).toEqual(song.notes.map(() => 'hit'));
        expect(rhythmDone(state)).toBe(true);
      }),
    );
  });

  it('only ever appends judgements, never more than there are notes', () => {
    const step = fc.record({
      waitMs: fc.integer({ min: 0, max: 700 }),
      lane: fc.option(fc.nat({ max: 3 })),
    });
    fc.assert(
      fc.property(songArb, fc.array(step, { maxLength: 60 }), (song, steps) => {
        let state = createRhythm(song);
        let elapsedMs = 0;
        for (const { waitMs, lane } of steps) {
          elapsedMs += waitMs;
          const next =
            lane === null ? advanceRhythm(state, elapsedMs) : pressRhythm(state, lane, elapsedMs);
          expect(next.judged.slice(0, state.judged.length)).toEqual(state.judged);
          expect(next.judged.length).toBeLessThanOrEqual(song.notes.length);
          expect(next.notes).toEqual(song.notes);
          expect(rhythmDone(next)).toBe(next.judged.length === song.notes.length);
          if (next.judged.length === state.judged.length) expect(next).toBe(state);
          state = next;
        }
      }),
    );
  });
});

describe('rhythm scores', () => {
  it.each([
    [[], 0, 0],
    [['miss', 'miss'], 0, 0],
    [['hit'], 1, 1],
    [['hit', 'hit', 'miss', 'hit'], 3, 2],
    [['hit', 'miss', 'hit', 'hit', 'hit'], 4, 3],
    [['miss', 'hit', 'hit', 'miss', 'hit', 'miss'], 3, 2],
  ] as const)('%j has %i hits and a best streak of %i', (judged, hits, streak) => {
    expect(need('countHits')(judged)).toBe(hits);
    expect(need('bestStreak')(judged)).toBe(streak);
  });
});
