import { nextRandom } from '../sim/bike.ts';
import { createRound, type MiniGameConfig } from './session.ts';

export const WEAVE_CONFIG: MiniGameConfig = {
  gameId: 'weave',
  durationMs: 32_000,
  easyTimeScale: 1.5,
  passScore: 2,
  goodScore: 3,
  maxScore: 3,
};

export type WeaveSymbol = 1 | 2 | 3;
export type WeavePatterns = readonly (readonly WeaveSymbol[])[];
export type WeavePhase = 'preview' | 'input' | 'done';

export interface WeaveState {
  readonly easy: boolean;
  readonly patterns: WeavePatterns;
  readonly phase: WeavePhase;
  readonly round: number;
  readonly entered: readonly WeaveSymbol[];
  readonly score: number;
  readonly previewStartMs: number;
}

const SYMBOLS: readonly WeaveSymbol[] = [1, 2, 3];
const PATTERN_LENGTHS = [3, 4, 5];
const PREVIEW_MS = { normal: 2500, easy: 4000 };

export function weavePreviewMs(easy: boolean): number {
  return easy ? PREVIEW_MS.easy : PREVIEW_MS.normal;
}

export function weavePatterns(seed: number): WeavePatterns {
  let next = seed >>> 0;
  return PATTERN_LENGTHS.map((length) =>
    Array.from({ length }, (): WeaveSymbol => {
      const roll = nextRandom(next);
      next = roll.seed;
      return SYMBOLS[Math.floor(roll.value * SYMBOLS.length)]!;
    }),
  );
}

export function createWeave(options: { easy: boolean; patterns: WeavePatterns }): WeaveState {
  const { easy, patterns } = options;
  return { easy, patterns, phase: 'preview', round: 0, entered: [], score: 0, previewStartMs: 0 };
}

function isOver(state: WeaveState, elapsedMs: number): boolean {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    throw new RangeError('elapsedMs must be a non-negative finite number');
  }
  return elapsedMs >= createRound(WEAVE_CONFIG, { easy: state.easy }).limitMs;
}

export function advanceWeave(state: WeaveState, elapsedMs: number): WeaveState {
  if (isOver(state, elapsedMs) || state.phase !== 'preview') return state;
  if (elapsedMs < state.previewStartMs + weavePreviewMs(state.easy)) return state;
  return { ...state, phase: 'input' };
}

export function pressWeave(state: WeaveState, symbol: WeaveSymbol, elapsedMs: number): WeaveState {
  const over = isOver(state, elapsedMs);
  if (!SYMBOLS.includes(symbol)) throw new RangeError('symbol must be 1, 2 or 3');
  if (over || state.phase !== 'input') return state;
  const pattern = state.patterns[state.round]!;
  const entered = [...state.entered, symbol];
  if (entered.length < pattern.length) return { ...state, entered };
  // tại sao: chỉ chấm khi đủ ký hiệu, để bấm sai giữa chừng không lộ đáp án.
  const score = state.score + (pattern.every((value, index) => value === entered[index]) ? 1 : 0);
  if (state.round === state.patterns.length - 1) {
    return { ...state, phase: 'done', entered, score };
  }
  return {
    ...state,
    phase: 'preview',
    round: state.round + 1,
    entered: [],
    score,
    previewStartMs: elapsedMs,
  };
}

// tại sao: hết lượt xem thì UI không còn lấy được hoa văn qua hàm này.
export function visibleWeavePattern(state: WeaveState): readonly WeaveSymbol[] | null {
  return state.phase === 'preview' ? state.patterns[state.round]! : null;
}

export function weaveScore(state: WeaveState): number {
  return state.score;
}
