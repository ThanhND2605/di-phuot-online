import { nextRandom } from '../sim/bike.ts';
import { countHits, type RhythmJudgement, type RhythmNote, type RhythmTiming } from './rhythm.ts';
import type { MiniGameConfig } from './session.ts';

export const KHEN_CONFIG: MiniGameConfig = {
  gameId: 'khen',
  durationMs: 30_000,
  easyTimeScale: 1.5,
  passScore: 12,
  goodScore: 19,
  maxScore: 24,
};

const NOTE_COUNT = 24;
const LANES = 4;
const FIRST_NOTE_MS = 2500;
const GAPS_MS = { normal: [700, 1050], easy: [1200, 1800] } as const;

export function khenTiming(easy: boolean): RhythmTiming {
  return { windowMs: easy ? 320 : 180, spoilMs: 200 };
}

export function khenNotes(seed: number, easy: boolean): readonly RhythmNote[] {
  const gaps = easy ? GAPS_MS.easy : GAPS_MS.normal;
  let next = seed >>> 0;
  const roll = (): number => {
    const step = nextRandom(next);
    next = step.seed;
    return step.value;
  };
  let atMs = FIRST_NOTE_MS;
  return Array.from({ length: NOTE_COUNT }, (_, i) => {
    // tại sao: luôn rút đủ hai số mỗi nốt để đổi chế độ dễ không làm đổi dãy lane.
    const lane = Math.floor(roll() * LANES);
    const gap = gaps[roll() < 0.5 ? 0 : 1];
    if (i > 0) atMs += gap;
    return { atMs, lane };
  });
}

export function khenScore(judged: readonly RhythmJudgement[]): number {
  return countHits(judged);
}
