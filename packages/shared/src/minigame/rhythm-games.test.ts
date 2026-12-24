import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createRound,
  gradeScore,
  type MiniGameConfig,
  type MiniGameGrade,
  type RewardClaim,
} from './session.ts';

interface RhythmNote {
  readonly atMs: number;
  readonly lane: number;
}
type RhythmJudgement = 'hit' | 'miss';
interface RhythmTiming {
  readonly windowMs: number;
  readonly spoilMs: number;
}
type Timing = (easy: boolean) => RhythmTiming;
type SeededNotes = (seed: number, easy: boolean) => readonly RhythmNote[];
type Score = (judged: readonly RhythmJudgement[]) => number;
interface GamesModule {
  createRhythm(options: { notes: readonly RhythmNote[] } & RhythmTiming): {
    readonly judged: readonly RhythmJudgement[];
  };
  KHEN_CONFIG: MiniGameConfig;
  khenTiming: Timing;
  khenNotes: SeededNotes;
  khenScore: Score;
  POUND_CAKE_CONFIG: MiniGameConfig;
  poundCakeTiming: Timing;
  poundCakeNotes(easy: boolean): readonly RhythmNote[];
  poundCakeScore: Score;
  SHUTTLECOCK_CONFIG: MiniGameConfig;
  shuttlecockTiming: Timing;
  shuttlecockNotes: SeededNotes;
  shuttlecockScore: Score;
  miniGameTitles(claims: readonly RewardClaim[]): readonly 'shuttlecock-ace'[];
}

// tại sao: đường dẫn nằm trong biến để typecheck vẫn chạy được khi các file này chưa có.
const loadErrors: string[] = [];
const load = (path: string): Promise<object> =>
  import(path).catch((error: unknown) => {
    loadErrors.push(String(error));
    return {};
  });
const mod: Partial<GamesModule> = Object.assign(
  {},
  await load('./rhythm.ts'),
  await load('./khen.ts'),
  await load('./pound-cake.ts'),
  await load('./shuttlecock.ts'),
);

function need<K extends keyof GamesModule>(name: K): GamesModule[K] {
  const value = mod[name];
  if (value === undefined) throw new Error(`Missing ${name}: ${loadErrors.join('; ')}`);
  return value as GamesModule[K];
}

const seedArb = fc.integer({ min: 0, max: 0xffff_ffff });
const seeds = Array.from({ length: 50 }, (_, seed) => seed);
const gapsOf = (notes: readonly RhythmNote[]) =>
  notes.slice(1).map((note, i) => note.atMs - notes[i]!.atMs);
const lanesOf = (notes: readonly RhythmNote[]) => notes.map((note) => note.lane);
const judgedOf = (text: string): RhythmJudgement[] =>
  [...text].map((mark) => (mark === 'h' ? 'hit' : 'miss'));

interface Game {
  name: string;
  config: () => MiniGameConfig;
  timing: (easy: boolean) => RhythmTiming;
  notes: SeededNotes;
  score: Score;
  expected: MiniGameConfig;
  easyLimitMs: number;
  windows: readonly [normal: number, easy: number];
  grades: readonly (readonly [score: number, grade: MiniGameGrade])[];
}

const games: readonly Game[] = [
  {
    name: 'khen',
    config: () => need('KHEN_CONFIG'),
    timing: (easy) => need('khenTiming')(easy),
    notes: (seed, easy) => need('khenNotes')(seed, easy),
    score: (judged) => need('khenScore')(judged),
    expected: {
      gameId: 'khen',
      durationMs: 30_000,
      easyTimeScale: 1.5,
      passScore: 12,
      goodScore: 19,
      maxScore: 24,
    },
    easyLimitMs: 45_000,
    windows: [180, 320],
    grades: [
      [11, 'low'],
      [12, 'pass'],
      [18, 'pass'],
      [19, 'good'],
      [24, 'good'],
    ],
  },
  {
    name: 'pound-cake',
    config: () => need('POUND_CAKE_CONFIG'),
    timing: (easy) => need('poundCakeTiming')(easy),
    notes: (_, easy) => need('poundCakeNotes')(easy),
    score: (judged) => need('poundCakeScore')(judged),
    expected: {
      gameId: 'pound-cake',
      durationMs: 25_000,
      easyTimeScale: 1.5,
      passScore: 10,
      goodScore: 16,
      maxScore: 20,
    },
    easyLimitMs: 37_500,
    windows: [150, 280],
    grades: [
      [9, 'low'],
      [10, 'pass'],
      [15, 'pass'],
      [16, 'good'],
      [20, 'good'],
    ],
  },
  {
    name: 'shuttlecock',
    config: () => need('SHUTTLECOCK_CONFIG'),
    timing: (easy) => need('shuttlecockTiming')(easy),
    notes: (seed, easy) => need('shuttlecockNotes')(seed, easy),
    score: (judged) => need('shuttlecockScore')(judged),
    expected: {
      gameId: 'shuttlecock',
      durationMs: 28_000,
      easyTimeScale: 1.5,
      passScore: 5,
      goodScore: 10,
      maxScore: 20,
    },
    easyLimitMs: 42_000,
    windows: [220, 380],
    grades: [
      [4, 'low'],
      [5, 'pass'],
      [9, 'pass'],
      [10, 'good'],
      [20, 'good'],
    ],
  },
];

describe.each(games)('$name rules', (game) => {
  it('has the agreed config, limits and grade edges', () => {
    expect(game.config()).toEqual(game.expected);
    expect(createRound(game.config(), { easy: false }).limitMs).toBe(game.expected.durationMs);
    expect(createRound(game.config(), { easy: true }).limitMs).toBe(game.easyLimitMs);
    for (const [score, grade] of game.grades) expect(gradeScore(game.config(), score)).toBe(grade);
  });

  it('widens only the hit window in easy mode', () => {
    expect(game.timing(false)).toEqual({ windowMs: game.windows[0], spoilMs: 200 });
    expect(game.timing(true)).toEqual({ windowMs: game.windows[1], spoilMs: 200 });
  });

  it.each([false, true])('fits every seed in the round and the rhythm rules: easy=%s', (easy) => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const notes = game.notes(seed, easy);
        const timing = game.timing(easy);
        expect(notes).toHaveLength(game.expected.maxScore);
        expect(notes[0]!.atMs).toBe(2500);
        expect(createRound(game.config(), { easy }).limitMs).toBeGreaterThan(
          notes.at(-1)!.atMs + timing.windowMs,
        );
        expect(need('createRhythm')({ notes, ...timing }).judged).toEqual([]);
        expect(game.notes(seed, easy)).toEqual(notes);
      }),
    );
  });

  it('keeps the lanes of a seed when easy mode changes', () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        expect(lanesOf(game.notes(seed, true))).toEqual(lanesOf(game.notes(seed, false)));
      }),
    );
  });

  it('gives the full score for a perfect run and zero for an empty one', () => {
    const { maxScore } = game.expected;
    expect(game.score(judgedOf('h'.repeat(maxScore)))).toBe(maxScore);
    expect(game.score(judgedOf('m'.repeat(maxScore)))).toBe(0);
    expect(game.score([])).toBe(0);
  });
});

describe('khen melody', () => {
  it.each([
    [false, [700, 1050]],
    [true, [1200, 1800]],
  ] as const)('uses only the short and long gap: easy=%s', (easy, allowed) => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        for (const gap of gapsOf(need('khenNotes')(seed, easy))) expect(allowed).toContain(gap);
      }),
    );
    const seen = new Set(seeds.flatMap((seed) => gapsOf(need('khenNotes')(seed, easy))));
    expect(seen).toEqual(new Set(allowed));
  });

  it('uses all four lanes and differs across seeds', () => {
    const tunes = seeds.map((seed) => need('khenNotes')(seed, false));
    expect(new Set(tunes.flatMap(lanesOf))).toEqual(new Set([0, 1, 2, 3]));
    expect(new Set(tunes.map((notes) => lanesOf(notes).join(''))).size).toBeGreaterThan(10);
    expect(new Set(tunes.map((notes) => gapsOf(notes).join(','))).size).toBeGreaterThan(10);
  });

  it('counts every hit, in a row or not', () => {
    expect(need('khenScore')(judgedOf('hhmhmhhh'))).toBe(6);
  });
});

describe('pound cake beat', () => {
  it('speeds up by 15 ms per beat on one lane', () => {
    const notes = need('poundCakeNotes')(false);
    expect(notes.slice(0, 4).map((note) => note.atMs)).toEqual([2500, 3600, 4685, 5755]);
    expect(gapsOf(notes)).toEqual(Array.from({ length: 19 }, (_, i) => 1100 - 15 * i));
    // 2500 + 19*1100 - 15*(0+1+...+18)
    expect(notes.at(-1)!.atMs).toBe(20_835);
    expect(lanesOf(notes)).toEqual(Array(20).fill(0));
  });

  it('keeps a steady beat in easy mode', () => {
    const notes = need('poundCakeNotes')(true);
    expect(gapsOf(notes)).toEqual(Array(19).fill(1500));
    expect(notes.at(-1)!.atMs).toBe(31_000);
  });

  it('counts every hit, in a row or not', () => {
    expect(need('poundCakeScore')(judgedOf('hhmhmhhh'))).toBe(6);
  });
});

describe('shuttlecock rally', () => {
  it.each([0, 7, 0xffff_ffff])('speeds up by 20 ms per hit, for seed %i', (seed) => {
    const notes = need('shuttlecockNotes')(seed, false);
    expect(gapsOf(notes)).toEqual(Array.from({ length: 19 }, (_, i) => 1300 - 20 * i));
    // 2500 + 19*1300 - 20*(0+1+...+18)
    expect(notes.at(-1)!.atMs).toBe(23_780);
    const easy = need('shuttlecockNotes')(seed, true);
    expect(gapsOf(easy)).toEqual(Array(19).fill(1900));
    expect(easy.at(-1)!.atMs).toBe(38_600);
  });

  it('uses left, middle and right, and differs across seeds', () => {
    const rallies = seeds.map((seed) => lanesOf(need('shuttlecockNotes')(seed, false)));
    expect(new Set(rallies.flat())).toEqual(new Set([0, 1, 2]));
    expect(new Set(rallies.map((lanes) => lanes.join(''))).size).toBeGreaterThan(10);
  });

  it('scores the longest rally, not the total', () => {
    expect(need('shuttlecockScore')(judgedOf('hhmhmhhh'))).toBe(3);
    // 18 lần đỡ được nhưng không chuỗi nào quá 9: vẫn chưa đủ mức "good".
    const split = need('shuttlecockScore')(judgedOf('hhhhhhhhhmhhhhhhhhhm'));
    expect(split).toBe(9);
    expect(gradeScore(need('SHUTTLECOCK_CONFIG'), split)).toBe('pass');
  });
});

describe('miniGameTitles', () => {
  const claim = (gameId: string, day = 0): RewardClaim => ({ gameId, placeId: 'place', day });

  it('has no title without a shuttlecock claim', () => {
    expect(need('miniGameTitles')([])).toEqual([]);
    expect(need('miniGameTitles')([claim('khen'), claim('pound-cake')])).toEqual([]);
  });

  it('gives the title once, however many shuttlecock claims there are', () => {
    expect(need('miniGameTitles')([claim('khen'), claim('shuttlecock')])).toEqual([
      'shuttlecock-ace',
    ]);
    expect(need('miniGameTitles')([claim('shuttlecock', 0), claim('shuttlecock', 1)])).toEqual([
      'shuttlecock-ace',
    ]);
  });
});
