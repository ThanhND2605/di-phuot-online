import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  advanceRound,
  createRound,
  decideReward,
  finishRound,
  gradeScore,
  skipRound,
  startRound,
  type MiniGameConfig,
  type RewardClaim,
  type RoundOutcome,
  type RoundState,
} from './session.ts';

const DAY_MIN = 24 * 60;

const config: MiniGameConfig = {
  gameId: 'corn',
  durationMs: 20_000,
  easyTimeScale: 1.5,
  passScore: 50,
  goodScore: 80,
  maxScore: 100,
};

const at = { placeId: 'yen-minh', clockMin: 2 * DAY_MIN + 600 };

function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

function running(
  overrides: Partial<MiniGameConfig> = {},
  options: { easy?: boolean; placeId?: string; clockMin?: number } = {},
): RoundState {
  const { easy = false, ...start } = options;
  const ready = createRound({ ...config, ...overrides }, { easy });
  return startRound(freeze(ready), { ...at, ...start }).state;
}

function play(
  score: number,
  overrides: Partial<MiniGameConfig> = {},
  options: { placeId?: string; clockMin?: number } = {},
): RoundOutcome {
  const { emitted } = finishRound(running(overrides, options), score);
  if (emitted === null) throw new Error('a running round must emit an outcome');
  return emitted;
}

describe('round lifecycle', () => {
  it('goes ready, running, result and emits the outcome once', () => {
    const ready = createRound(config, { easy: false });
    expect(ready.status).toBe('ready');

    const started = startRound(freeze(ready), at);
    expect(started.state.status).toBe('running');
    expect(started.emitted).toBeNull();
    expect(ready.status).toBe('ready');

    const done = finishRound(freeze(started.state), 90);
    expect(done.state.status).toBe('result');
    expect(done.emitted).toEqual({
      type: 'result',
      grade: 'good',
      gameId: 'corn',
      placeId: 'yen-minh',
      day: 2,
    });
  });

  it('ignores time and finish before the round starts', () => {
    const ready = freeze(createRound(config, { easy: false }));
    for (const step of [
      advanceRound(ready, { elapsedMs: 60_000, score: 100 }),
      finishRound(ready, 100),
    ]) {
      expect(step.emitted).toBeNull();
      expect(step.state).toEqual(ready);
    }
  });

  it.each([
    ['ready', () => createRound(config, { easy: false })],
    ['running', () => running()],
  ])('skips from %s with no grade, so the caller takes the original branch', (_name, make) => {
    const skipped = skipRound(freeze(make()));
    expect(skipped.state.status).toBe('result');
    expect(skipped.emitted).toStrictEqual({ type: 'skipped', gameId: 'corn' });
  });

  it.each([
    ['a finished round', () => finishRound(running(), 90).state],
    ['a timed out round', () => advanceRound(running(), { elapsedMs: 20_000, score: 90 }).state],
    ['a skipped ready round', () => skipRound(createRound(config, { easy: false })).state],
    ['a skipped running round', () => skipRound(running()).state],
  ])('emits nothing more after %s', (_name, make) => {
    const ended = freeze(make());
    for (const step of [
      startRound(ended, at),
      advanceRound(ended, { elapsedMs: 60_000, score: 100 }),
      finishRound(ended, 100),
      skipRound(ended),
    ]) {
      expect(step.emitted).toBeNull();
      expect(step.state).toEqual(ended);
    }
  });

  it('does not rebind place or day when start is repeated', () => {
    const again = startRound(freeze(running()), { placeId: 'meo-vac', clockMin: 9 * DAY_MIN });
    expect(again.emitted).toBeNull();
    expect(finishRound(again.state, 90).emitted).toMatchObject({ placeId: 'yen-minh', day: 2 });
  });

  it('keeps the start day when the round ends after midnight', () => {
    const state = running({}, { clockMin: 3 * DAY_MIN - 1 });
    const { emitted } = advanceRound(state, { elapsedMs: 20_000, score: 90 });
    expect(emitted).toMatchObject({ day: 2 });
  });

  it.each([
    [0, 0],
    [DAY_MIN - 0.5, 0],
    [DAY_MIN, 1],
    [5 * DAY_MIN + 90.25, 5],
  ])('derives an integer game day from clock minute %d', (clockMin, day) => {
    expect(play(90, {}, { clockMin })).toMatchObject({ day });
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('rejects start clock %d', (clockMin) => {
    const ready = createRound(config, { easy: false });
    expect(() => startRound(ready, { ...at, clockMin })).toThrow(RangeError);
  });

  it('rejects an empty place id', () => {
    const ready = createRound(config, { easy: false });
    expect(() => startRound(ready, { ...at, placeId: '' })).toThrow(RangeError);
  });
});

describe('time limit', () => {
  it.each([20_000, 60_000])('ends a %i ms round exactly at the limit', (durationMs) => {
    const state = freeze(running({ durationMs }));
    const before = advanceRound(state, { elapsedMs: durationMs - 1, score: 90 });
    expect(before.state.status).toBe('running');
    expect(before.emitted).toBeNull();

    const limit = advanceRound(before.state, { elapsedMs: durationMs, score: 60 });
    expect(limit.state.status).toBe('result');
    expect(limit.emitted).toMatchObject({ type: 'result', grade: 'pass' });
  });

  it('treats elapsed as total time since start, not as a delta', () => {
    const first = advanceRound(running(), { elapsedMs: 12_000, score: 0 });
    const second = advanceRound(first.state, { elapsedMs: 15_000, score: 0 });
    expect(second.state.status).toBe('running');
    expect(second.emitted).toBeNull();
  });

  it('ends a round when a late frame overshoots the limit', () => {
    const { state } = advanceRound(running(), { elapsedMs: 25_000, score: 90 });
    expect(state.status).toBe('result');
  });

  it('stretches the limit in easy mode', () => {
    const state = running({}, { easy: true });
    const before = advanceRound(state, { elapsedMs: 29_999, score: 90 });
    expect(before.state.status).toBe('running');
    const limit = advanceRound(before.state, { elapsedMs: 30_000, score: 90 });
    expect(limit.state.status).toBe('result');
  });

  it('never stretches easy mode past 60 seconds', () => {
    const state = running({ durationMs: 50_000 }, { easy: true });
    expect(advanceRound(state, { elapsedMs: 59_999, score: 0 }).state.status).toBe('running');
    expect(advanceRound(state, { elapsedMs: 60_000, score: 0 }).state.status).toBe('result');
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('rejects elapsed %d', (elapsedMs) => {
    const state = running();
    expect(() => advanceRound(state, { elapsedMs, score: 0 })).toThrow(RangeError);
  });

  it.each<[string, Partial<MiniGameConfig>]>([
    ['duration below 20 s', { durationMs: 19_999 }],
    ['duration above 60 s', { durationMs: 60_001 }],
    ['NaN duration', { durationMs: Number.NaN }],
    ['easy mode that is faster', { easyTimeScale: 0.9 }],
    ['unbounded easy mode', { easyTimeScale: 10 }],
    ['infinite easy scale', { easyTimeScale: Number.POSITIVE_INFINITY }],
    ['NaN easy scale', { easyTimeScale: Number.NaN }],
    ['pass above good', { passScore: 81 }],
    ['good above max', { goodScore: 101 }],
    ['negative pass', { passScore: -1 }],
    ['NaN good threshold', { goodScore: Number.NaN }],
    ['infinite max', { maxScore: Number.POSITIVE_INFINITY }],
    ['empty game id', { gameId: '' }],
  ])('rejects config with %s', (_name, overrides) => {
    expect(() => createRound({ ...config, ...overrides }, { easy: false })).toThrow(RangeError);
  });
});

describe('grading', () => {
  it.each([
    [0, 'low'],
    [49.9, 'low'],
    [50, 'pass'],
    [79.9, 'pass'],
    [80, 'good'],
    [100, 'good'],
  ])('grades score %d as %s', (score, grade) => {
    expect(gradeScore(config, score)).toBe(grade);
    expect(play(score)).toMatchObject({ grade });
  });

  it('takes thresholds from the game config', () => {
    const other = { ...config, passScore: 3, goodScore: 7, maxScore: 10 };
    expect([2, 3, 6, 7].map((score) => gradeScore(other, score))).toEqual([
      'low',
      'pass',
      'pass',
      'good',
    ]);
  });

  it.each([-1, 100.1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects score %d so it can never be rewarded',
    (score) => {
      const state = freeze(running());
      expect(() => gradeScore(config, score)).toThrow(RangeError);
      expect(() => finishRound(state, score)).toThrow(RangeError);
      expect(() => advanceRound(state, { elapsedMs: 20_000, score })).toThrow(RangeError);
    },
  );
});

describe('reward quota', () => {
  const key: RewardClaim = { gameId: 'corn', placeId: 'yen-minh', day: 2 };

  it('grants the first good result and records its claim without mutating input', () => {
    const claimed: readonly RewardClaim[] = freeze([]);
    const outcome = freeze(play(90));
    expect(decideReward(claimed, outcome)).toStrictEqual({ grant: true, claimed: [key] });
    expect(claimed).toEqual([]);
  });

  it('still grades a replay as good but grants nothing', () => {
    const first = decideReward([], play(90));
    const replay = play(100);
    expect(replay).toMatchObject({ grade: 'good' });
    expect(decideReward(freeze(first.claimed), replay)).toStrictEqual({
      grant: false,
      claimed: [key],
    });
  });

  it.each<[string, () => RoundOutcome]>([
    ['pass', () => play(60)],
    ['low', () => play(10)],
    ['skip before start', () => emittedSkip(createRound(config, { easy: false }))],
    ['skip while running', () => emittedSkip(running())],
  ])('%s grants nothing, costs nothing and keeps the quota', (_name, make) => {
    const miss = decideReward(freeze([]), make());
    expect(miss).toStrictEqual({ grant: false, claimed: [] });
    expect(decideReward(miss.claimed, play(90)).grant).toBe(true);
  });

  it.each<[string, () => RoundOutcome, RewardClaim]>([
    ['day', () => play(90, {}, { clockMin: 3 * DAY_MIN }), { ...key, day: 3 }],
    ['game', () => play(90, { gameId: 'weave' }), { ...key, gameId: 'weave' }],
    ['place', () => play(90, {}, { placeId: 'meo-vac' }), { ...key, placeId: 'meo-vac' }],
  ])('rewards another %s independently', (_name, make, other) => {
    const result = decideReward(freeze([{ ...key }]), make());
    expect(result.grant).toBe(true);
    expect(result.claimed).toHaveLength(2);
    expect(result.claimed).toEqual(expect.arrayContaining([key, other]));
  });

  it('grants each game, place and day at most once over any play order', () => {
    const attempt = fc.record({
      gameId: fc.constantFrom('corn', 'weave'),
      placeId: fc.constantFrom('yen-minh', 'meo-vac'),
      day: fc.integer({ min: 0, max: 2 }),
      score: fc.integer({ min: 0, max: 100 }),
    });
    fc.assert(
      fc.property(fc.array(attempt, { maxLength: 40 }), (attempts) => {
        let claimed: readonly RewardClaim[] = [];
        const granted: string[] = [];
        const earned = new Set<string>();
        for (const { gameId, placeId, day, score } of attempts) {
          const outcome = play(score, { gameId }, { placeId, clockMin: day * DAY_MIN });
          const decision = decideReward(freeze(claimed), outcome);
          claimed = decision.claimed;
          const id = JSON.stringify([gameId, placeId, day]);
          if (decision.grant) granted.push(id);
          if (score >= config.goodScore) earned.add(id);
        }
        expect(granted.sort()).toEqual([...earned].sort());
      }),
    );
  });
});

function emittedSkip(state: RoundState): RoundOutcome {
  const { emitted } = skipRound(state);
  if (emitted === null) throw new Error('skip must emit an outcome');
  return emitted;
}
