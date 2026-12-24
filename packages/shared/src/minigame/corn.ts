import { createRound, type MiniGameConfig } from './session.ts';

export const CORN_CONFIG: MiniGameConfig = {
  gameId: 'corn',
  durationMs: 24_000,
  easyTimeScale: 1.5,
  passScore: 2,
  goodScore: 3,
  maxScore: 3,
};

export type CornTurn = 'pending' | 'hit' | 'miss';

export interface CornState {
  readonly easy: boolean;
  readonly turns: readonly CornTurn[];
}

export interface CornWindow {
  readonly startMs: number;
  readonly endMs: number;
}

export interface CornCue extends CornWindow {
  readonly index: number;
  readonly phase: 'upcoming' | 'open' | 'turned' | 'passed';
}

const TURN_COUNT = CORN_CONFIG.maxScore;
// tại sao: chế độ dễ cho sai số gấp đôi, rộng hơn mức giãn 1,5 lần của cả lượt.
const HALF_WINDOW_MS = { normal: 1000, easy: 2000 };

function schedule(easy: boolean) {
  const { limitMs } = createRound(CORN_CONFIG, { easy });
  const spacingMs = limitMs / (TURN_COUNT + 1);
  const halfMs = easy ? HALF_WINDOW_MS.easy : HALF_WINDOW_MS.normal;
  const windows: CornWindow[] = Array.from({ length: TURN_COUNT }, (_, index) => {
    const centreMs = spacingMs * (index + 1);
    return { startMs: centreMs - halfMs, endMs: centreMs + halfMs };
  });
  return { limitMs, spacingMs, windows };
}

export function cornWindows(easy: boolean): readonly CornWindow[] {
  return schedule(easy).windows;
}

function requireElapsed(elapsedMs: number): void {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    throw new RangeError('elapsedMs must be a non-negative finite number');
  }
}

export function createCorn({ easy }: { easy: boolean }): CornState {
  return { easy, turns: Array.from({ length: TURN_COUNT }, (): CornTurn => 'pending') };
}

// tại sao: ranh giới giữa hai lần trở nằm giữa hai tâm, nên bấm trễ không ăn mất lần sau.
export function cornCue(state: CornState, elapsedMs: number): CornCue {
  requireElapsed(elapsedMs);
  const { spacingMs, windows } = schedule(state.easy);
  const slice = Math.floor((elapsedMs - spacingMs / 2) / spacingMs);
  const index = Math.max(0, Math.min(TURN_COUNT - 1, slice));
  const window = windows[index]!;
  const phase =
    state.turns[index] !== 'pending'
      ? 'turned'
      : elapsedMs < window.startMs
        ? 'upcoming'
        : elapsedMs <= window.endMs
          ? 'open'
          : 'passed';
  return { ...window, index, phase };
}

// tại sao: lần bấm đầu tiên của mỗi lượt quyết định luôn, để bấm liên tục không thắng được.
export function turnCorn(state: CornState, elapsedMs: number): CornState {
  const { index, phase } = cornCue(state, elapsedMs);
  if (phase === 'turned' || elapsedMs >= schedule(state.easy).limitMs) return state;
  const turns = [...state.turns];
  turns[index] = phase === 'open' ? 'hit' : 'miss';
  return { ...state, turns };
}

export function cornScore(state: CornState): number {
  return state.turns.filter((turn) => turn === 'hit').length;
}
