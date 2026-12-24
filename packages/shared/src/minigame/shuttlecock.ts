import { nextRandom } from '../sim/bike.ts';
import { bestStreak, type RhythmJudgement, type RhythmNote, type RhythmTiming } from './rhythm.ts';
import type { MiniGameConfig, RewardClaim } from './session.ts';

export const SHUTTLECOCK_CONFIG: MiniGameConfig = {
  gameId: 'shuttlecock',
  durationMs: 28_000,
  easyTimeScale: 1.5,
  passScore: 5,
  goodScore: 10,
  maxScore: 20,
};

const NOTE_COUNT = 20;
const LANES = 3;
const FIRST_NOTE_MS = 2500;

export function shuttlecockTiming(easy: boolean): RhythmTiming {
  return { windowMs: easy ? 380 : 220, spoilMs: 200 };
}

export function shuttlecockNotes(seed: number, easy: boolean): readonly RhythmNote[] {
  let next = seed >>> 0;
  let atMs = FIRST_NOTE_MS;
  return Array.from({ length: NOTE_COUNT }, (_, i) => {
    const step = nextRandom(next);
    next = step.seed;
    // Cầu bay nhanh dần theo từng lượt đỡ; chế độ dễ giữ nhịp đều.
    if (i > 0) atMs += easy ? 1900 : 1300 - 20 * (i - 1);
    return { atMs, lane: Math.floor(step.value * LANES) };
  });
}

export function shuttlecockScore(judged: readonly RhythmJudgement[]): number {
  return bestStreak(judged);
}

export function miniGameTitles(claims: readonly RewardClaim[]): readonly 'shuttlecock-ace'[] {
  return claims.some((claim) => claim.gameId === SHUTTLECOCK_CONFIG.gameId)
    ? ['shuttlecock-ace']
    : [];
}
