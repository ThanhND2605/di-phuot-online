import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { advanceRound, createRound, gradeScore, startRound } from './session.ts';
import {
  WEAVE_CONFIG,
  advanceWeave,
  createWeave,
  pressWeave,
  visibleWeavePattern,
  weavePatterns,
  weavePreviewMs,
  weaveScore,
  type WeavePatterns,
  type WeaveState,
  type WeaveSymbol,
} from './weave.ts';

// Contract: three rounds of 3, 4 and 5 symbols. Each round shows its pattern (preview), then
// hides it while the player presses 1-3 (input). A round is judged once all its symbols are in:
// one point if every symbol matches in order, otherwise nothing and the next round still plays.
// A preview starts at 0 for the first round, then at the time of the press that ended a round.
const PATTERNS: WeavePatterns = [
  [1, 2, 3],
  [3, 3, 1, 2],
  [2, 1, 3, 1, 2],
];
const SYMBOLS: readonly WeaveSymbol[] = [1, 2, 3];
const modes = [
  { easy: false, limitMs: 32_000, previewMs: 2500 },
  { easy: true, limitMs: 48_000, previewMs: 4000 },
] as const;

const other = (symbol: WeaveSymbol): WeaveSymbol =>
  symbol === 3 ? 1 : ((symbol + 1) as WeaveSymbol);

const pressAll = (state: WeaveState, symbols: readonly WeaveSymbol[], elapsedMs: number) =>
  symbols.reduce((next, symbol) => pressWeave(next, symbol, elapsedMs), state);

/** Plays one whole round: waits out the preview, then presses every symbol at the same time. */
function playRound(state: WeaveState, correct: boolean, atMs: number): WeaveState {
  const pattern = PATTERNS[state.round]!;
  const symbols = correct ? pattern : pattern.map((s, i) => (i === 0 ? other(s) : s));
  return pressAll(advanceWeave(state, atMs), symbols, atMs);
}

describe('weave round config', () => {
  it('describes three points where only a perfect cloth is good', () => {
    expect(WEAVE_CONFIG).toEqual({
      gameId: 'weave',
      durationMs: 32_000,
      easyTimeScale: 1.5,
      passScore: 2,
      goodScore: 3,
      maxScore: 3,
    });
    expect([0, 1, 2, 3].map((score) => gradeScore(WEAVE_CONFIG, score))).toEqual([
      'low',
      'low',
      'pass',
      'good',
    ]);
  });

  it.each(modes)('fits the shared round limits: easy=$easy', ({ easy, limitMs }) => {
    expect(createRound(WEAVE_CONFIG, { easy }).limitMs).toBe(limitMs);
  });

  it('shows the pattern longer in easy mode', () => {
    expect(weavePreviewMs(false)).toBe(2500);
    expect(weavePreviewMs(true)).toBe(4000);
  });
});

describe('weave patterns from a seed', () => {
  it('are always 3, 4 and 5 symbols from 1-3, and repeatable', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffff_ffff }), (seed) => {
        const patterns = weavePatterns(seed);
        expect(patterns.map((pattern) => pattern.length)).toEqual([3, 4, 5]);
        for (const symbol of patterns.flat()) expect(SYMBOLS).toContain(symbol);
        expect(weavePatterns(seed)).toEqual(patterns);
      }),
    );
  });

  it('give different cloth across seeds and use every symbol', () => {
    const all = Array.from({ length: 50 }, (_, seed) => weavePatterns(seed));
    expect(new Set(all.map((patterns) => JSON.stringify(patterns))).size).toBeGreaterThan(10);
    expect(new Set(all.flat(2))).toEqual(new Set(SYMBOLS));
  });
});

describe.each(modes)('weave rounds, easy=$easy', ({ easy, limitMs, previewMs }) => {
  const create = () => createWeave({ easy, patterns: PATTERNS });

  it('starts by showing the first pattern and ignores presses while it is shown', () => {
    const start = create();
    expect(start).toMatchObject({ phase: 'preview', round: 0 });
    expect(weaveScore(start)).toBe(0);
    expect(visibleWeavePattern(start)).toEqual(PATTERNS[0]);
    expect(pressWeave(start, 1, 0)).toEqual(start);
    const late = advanceWeave(start, previewMs - 1);
    expect(late.phase).toBe('preview');
    expect(pressWeave(late, 1, previewMs - 1)).toEqual(late);
  });

  it('hides the pattern as soon as the preview is over', () => {
    const input = advanceWeave(create(), previewMs);
    expect(input).toMatchObject({ phase: 'input', round: 0 });
    expect(visibleWeavePattern(input)).toBeNull();
  });

  it('previews every next round again, timed from the press that ended the last one', () => {
    let state = playRound(create(), true, 10_000);
    for (const [round, endedAt] of [
      [1, 10_000],
      [2, 20_000],
    ] as const) {
      expect(state).toMatchObject({ phase: 'preview', round });
      expect(visibleWeavePattern(state)).toEqual(PATTERNS[round]);
      expect(pressWeave(state, 1, endedAt)).toEqual(state);
      expect(advanceWeave(state, endedAt + previewMs - 1).phase).toBe('preview');
      expect(advanceWeave(state, endedAt + previewMs).phase).toBe('input');
      if (round === 1) state = playRound(state, true, 20_000);
    }
  });

  it('judges a round only after its last symbol', () => {
    let state = advanceWeave(create(), previewMs);
    state = pressAll(state, [1, 2], previewMs);
    expect(state).toMatchObject({ phase: 'input', round: 0 });
    expect(weaveScore(state)).toBe(0);
    state = pressWeave(state, 3, previewMs);
    expect(state).toMatchObject({ phase: 'preview', round: 1 });
    expect(weaveScore(state)).toBe(1);
  });

  it.each([
    ['reversed', [3, 2, 1]],
    ['swapped', [2, 1, 3]],
    ['wrong first', [2, 2, 3]],
    ['wrong last', [1, 2, 2]],
  ] as const)('gives no point for a %s round but still plays the rest', (_, symbols) => {
    const at = previewMs;
    let state = pressAll(advanceWeave(create(), at), symbols, at);
    expect(state).toMatchObject({ phase: 'preview', round: 1 });
    expect(weaveScore(state)).toBe(0);
    state = playRound(state, true, 10_000);
    state = playRound(state, true, 20_000);
    expect(state.phase).toBe('done');
    expect(weaveScore(state)).toBe(2);
  });

  it.each([
    [[true, true, true], 3, 'good'],
    [[false, true, true], 2, 'pass'],
    [[true, false, true], 2, 'pass'],
    [[true, true, false], 2, 'pass'],
    [[true, false, false], 1, 'low'],
    [[false, false, false], 0, 'low'],
  ] as const)('scores rounds %j as %i (%s)', (rounds, score, grade) => {
    let state = create();
    rounds.forEach((correct, i) => {
      state = playRound(state, correct, (i + 1) * 8000);
    });
    expect(state.phase).toBe('done');
    expect(weaveScore(state)).toBe(score);
    const running = startRound(createRound(WEAVE_CONFIG, { easy }), {
      placeId: 'place',
      clockMin: 600,
    }).state;
    const step = advanceRound(running, { elapsedMs: limitMs, score: weaveScore(state) });
    expect(step.emitted).toMatchObject({ type: 'result', gameId: 'weave', grade });
  });

  it('stays finished, with no extra points from more presses', () => {
    let done = create();
    for (const at of [8000, 16_000, 24_000]) done = playRound(done, true, at);
    expect(visibleWeavePattern(done)).toBeNull();
    for (const symbol of SYMBOLS) expect(pressWeave(done, symbol, 25_000)).toEqual(done);
    expect(advanceWeave(done, 30_000)).toEqual(done);
  });

  it('counts the last press just before the limit but not at or after it', () => {
    let state = playRound(create(), true, 8000);
    state = playRound(state, true, 16_000);
    state = pressAll(advanceWeave(state, limitMs - 100), [2, 1, 3, 1], limitMs - 100);
    expect(weaveScore(pressWeave(state, 2, limitMs - 1))).toBe(3);
    for (const late of [limitMs, limitMs + 1, limitMs * 10]) {
      expect(pressWeave(state, 2, late)).toEqual(state);
    }
  });

  it('does not open input once time is up', () => {
    const start = create();
    expect(advanceWeave(start, limitMs)).toEqual(start);
  });

  it('leaves time to enter all twelve symbols at a relaxed one second each', () => {
    const round = createRound(WEAVE_CONFIG, { easy });
    expect(3 * weavePreviewMs(easy) + 12 * 1000).toBeLessThan(round.limitMs);
  });

  it.each([-1, Number.NaN, Infinity])('rejects elapsed time %s', (elapsedMs) => {
    expect(() => advanceWeave(create(), elapsedMs)).toThrow(RangeError);
    const input = advanceWeave(create(), previewMs);
    expect(() => pressWeave(input, 1, elapsedMs)).toThrow(RangeError);
  });

  it.each([0, 4, 1.5, Number.NaN])('rejects symbol %s', (symbol) => {
    const input = advanceWeave(create(), previewMs);
    expect(() => pressWeave(input, symbol as WeaveSymbol, previewMs)).toThrow(RangeError);
  });

  it('does not mutate earlier states or the given patterns', () => {
    const input = advanceWeave(create(), previewMs);
    const partial = pressAll(input, [1, 2], previewMs);
    const before = JSON.stringify([input, partial, PATTERNS]);
    pressWeave(input, 2, previewMs);
    pressWeave(partial, 3, previewMs);
    expect(JSON.stringify([input, partial, PATTERNS])).toBe(before);
  });

  it('never loses points or scores more than the rounds it has finished', () => {
    const step = fc.record({
      // 0 means "only let time pass".
      symbol: fc.constantFrom(0, 1, 2, 3),
      waitMs: fc.integer({ min: 0, max: previewMs * 2 }),
    });
    fc.assert(
      fc.property(fc.array(step, { maxLength: 60 }), (steps) => {
        let state = create();
        let elapsedMs = 0;
        for (const { symbol, waitMs } of steps) {
          elapsedMs += waitMs;
          const next =
            symbol === 0
              ? advanceWeave(state, elapsedMs)
              : pressWeave(state, symbol as WeaveSymbol, elapsedMs);
          expect(weaveScore(next)).toBeGreaterThanOrEqual(weaveScore(state));
          expect(weaveScore(next)).toBeLessThanOrEqual(
            next.round + (next.phase === 'done' ? 1 : 0),
          );
          expect(weaveScore(next)).toBeLessThanOrEqual(WEAVE_CONFIG.maxScore);
          if (next.phase !== 'preview') expect(visibleWeavePattern(next)).toBeNull();
          if (state.phase === 'done' || elapsedMs >= limitMs) expect(next).toEqual(state);
          state = next;
        }
      }),
    );
  });
});
