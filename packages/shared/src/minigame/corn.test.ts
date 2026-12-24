import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CORN_CONFIG, cornScore, createCorn, turnCorn, type CornState } from './corn.ts';
import { advanceRound, createRound, gradeScore, startRound } from './session.ts';

// Contract: turn i is hit inside an edge-inclusive window. The FIRST tap of a turn's slice
// decides it (hit or miss); slices are split halfway between window centres.
// normal (24 s): windows 5-7 s, 11-13 s, 17-19 s; slices [0, 9 s), [9 s, 15 s), [15 s, 24 s)
// easy   (36 s): windows 7-11 s, 16-20 s, 25-29 s; slices [0, 13.5 s), [13.5 s, 22.5 s), [22.5 s, 36 s)
const modes = [
  {
    easy: false,
    limitMs: 24_000,
    windows: [
      [5000, 7000],
      [11_000, 13_000],
      [17_000, 19_000],
    ],
    sliceStarts: [0, 9000, 15_000],
  },
  {
    easy: true,
    limitMs: 36_000,
    windows: [
      [7000, 11_000],
      [16_000, 20_000],
      [25_000, 29_000],
    ],
    sliceStarts: [0, 13_500, 22_500],
  },
] as const;

const play = (easy: boolean, taps: readonly number[]): CornState =>
  taps.reduce(turnCorn, createCorn({ easy }));

describe('corn round config', () => {
  it('describes three turns where only a perfect round is good', () => {
    expect(CORN_CONFIG).toEqual({
      gameId: 'corn',
      durationMs: 24_000,
      easyTimeScale: 1.5,
      passScore: 2,
      goodScore: 3,
      maxScore: 3,
    });
    expect([0, 1, 2, 3].map((score) => gradeScore(CORN_CONFIG, score))).toEqual([
      'low',
      'low',
      'pass',
      'good',
    ]);
  });

  it.each(modes)('fits the shared round limits: easy=$easy', ({ easy, limitMs }) => {
    expect(createRound(CORN_CONFIG, { easy }).limitMs).toBe(limitMs);
  });
});

describe.each(modes)('turnCorn, easy=$easy', ({ easy, limitMs, windows, sliceStarts }) => {
  const [first, second, third] = windows;
  const starts = windows.map(([start]): number => start);
  const ends = windows.map(([, end]): number => end);

  it('starts with three undecided turns and no points', () => {
    const state = createCorn({ easy });
    expect(state).toEqual({ easy, turns: ['pending', 'pending', 'pending'] });
    expect(cornScore(state)).toBe(0);
  });

  it.each([
    ['opening', starts],
    ['closing', ends],
  ])('counts taps on the %s edge of every window', (_, taps) => {
    const state = play(easy, taps);
    expect(state.turns).toEqual(['hit', 'hit', 'hit']);
    expect(cornScore(state)).toBe(3);
  });

  it.each([0, 1, 2])('misses turn %i one millisecond outside its window', (index) => {
    for (const outside of [starts[index]! - 1, ends[index]! + 1]) {
      const taps = [...starts];
      taps[index] = outside;
      const state = play(easy, taps);
      expect(state.turns[index]).toBe('miss');
      expect(cornScore(state)).toBe(2);
    }
  });

  it('keeps a skipped turn undecided and worth nothing', () => {
    const state = play(easy, [first[0], third[0]]);
    expect(state.turns).toEqual(['hit', 'pending', 'hit']);
    expect(cornScore(state)).toBe(2);
    expect(cornScore(play(easy, [second[0]]))).toBe(1);
  });

  it('spends the turn on an early tap, so a later well-timed tap cannot fix it', () => {
    const state = play(easy, [first[0] - 1, first[0]]);
    expect(state.turns).toEqual(['miss', 'pending', 'pending']);
    expect(cornScore(state)).toBe(0);
  });

  it('does not add a point for repeated taps inside one window', () => {
    const state = play(easy, [first[0], first[0], first[0] + 1, first[1]]);
    expect(state.turns).toEqual(['hit', 'pending', 'pending']);
    expect(cornScore(state)).toBe(1);
  });

  it('splits turns halfway, so a late tap never spends the next turn', () => {
    const late = play(easy, [sliceStarts[1] - 1, second[0]]);
    expect(late.turns).toEqual(['miss', 'hit', 'pending']);
    const next = play(easy, [sliceStarts[1], second[0]]);
    expect(next.turns).toEqual(['pending', 'miss', 'pending']);
    const last = play(easy, [sliceStarts[2] - 1, third[0]]);
    expect(last.turns).toEqual(['pending', 'miss', 'hit']);
  });

  it.each([100, 250, 500, 1000])('cannot be won by tapping every %i ms', (everyMs) => {
    const taps = Array.from({ length: Math.ceil(limitMs / everyMs) }, (_, i) => i * everyMs);
    const score = cornScore(play(easy, taps));
    expect(gradeScore(CORN_CONFIG, score)).toBe('low');
  });

  it('ignores taps once time is up', () => {
    const state = play(easy, [first[0]]);
    for (const late of [limitMs, limitMs + 1, limitMs * 10]) {
      expect(turnCorn(state, late)).toEqual(state);
    }
  });

  it.each([-1, Number.NaN, Infinity])('rejects elapsed time %s', (elapsedMs) => {
    expect(() => turnCorn(createCorn({ easy }), elapsedMs)).toThrow(RangeError);
  });

  it('does not mutate the previous state', () => {
    const state = createCorn({ easy });
    const before = { ...state, turns: [...state.turns] };
    turnCorn(state, first[0]);
    expect(state).toEqual(before);
  });

  it('finishes the shared round with a good grade after three hits', () => {
    const running = startRound(createRound(CORN_CONFIG, { easy }), {
      placeId: 'place',
      clockMin: 600,
    }).state;
    const step = advanceRound(running, {
      elapsedMs: limitMs,
      score: cornScore(play(easy, starts)),
    });
    expect(step.emitted).toMatchObject({ type: 'result', gameId: 'corn', grade: 'good' });
  });

  it('never rewrites a decided turn or leaves the score range', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: limitMs * 2 })), (raw) => {
        let state = createCorn({ easy });
        for (const tap of [...raw].sort((a, b) => a - b)) {
          const next = turnCorn(state, tap);
          state.turns.forEach((turn, index) => {
            if (turn !== 'pending') expect(next.turns[index]).toBe(turn);
          });
          expect(next.turns.filter((turn) => turn !== 'pending').length).toBeLessThanOrEqual(
            state.turns.filter((turn) => turn !== 'pending').length + 1,
          );
          expect(cornScore(next)).toBe(next.turns.filter((turn) => turn === 'hit').length);
          expect(cornScore(next)).toBeGreaterThanOrEqual(cornScore(state));
          expect(cornScore(next)).toBeLessThanOrEqual(CORN_CONFIG.maxScore);
          state = next;
        }
      }),
    );
  });
});

it('gives easy mode a wider window for the same relative timing error', () => {
  // 1500 ms away from the first window's centre: 6 s normal, 9 s easy.
  expect(cornScore(play(false, [7500]))).toBe(0);
  expect(cornScore(play(true, [10_500]))).toBe(1);
});
