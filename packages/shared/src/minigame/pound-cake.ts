import { countHits, type RhythmJudgement, type RhythmNote, type RhythmTiming } from './rhythm.ts';
import type { MiniGameConfig } from './session.ts';

export const POUND_CAKE_CONFIG: MiniGameConfig = {
  gameId: 'pound-cake',
  durationMs: 25_000,
  easyTimeScale: 1.5,
  passScore: 10,
  goodScore: 16,
  maxScore: 20,
};

const NOTE_COUNT = 20;
const FIRST_NOTE_MS = 2500;

export function poundCakeTiming(easy: boolean): RhythmTiming {
  return { windowMs: easy ? 280 : 150, spoilMs: 200 };
}

export function poundCakeNotes(easy: boolean): readonly RhythmNote[] {
  let atMs = FIRST_NOTE_MS;
  return Array.from({ length: NOTE_COUNT }, (_, i) => {
    // Nhịp chày nhanh dần theo từng chày; chế độ dễ giữ nhịp đều.
    if (i > 0) atMs += easy ? 1500 : 1100 - 15 * (i - 1);
    return { atMs, lane: 0 };
  });
}

export function poundCakeScore(judged: readonly RhythmJudgement[]): number {
  return countHits(judged);
}
