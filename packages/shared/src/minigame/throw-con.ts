import { nextRandom } from '../sim/bike.ts';
import { createRound, type MiniGameConfig } from './session.ts';

export const THROW_CON_CONFIG: MiniGameConfig = {
  gameId: 'throw-con',
  durationMs: 36_000,
  easyTimeScale: 1.5,
  passScore: 2,
  goodScore: 3,
  maxScore: 3,
};

export interface ThrowConTarget {
  readonly startAngle: number;
  readonly targetPower: number;
}

export type ThrowConPhase = 'aim' | 'power' | 'done';

export interface ThrowConState {
  readonly easy: boolean;
  readonly throws: readonly ThrowConTarget[];
  readonly phase: ThrowConPhase;
  readonly throwIndex: number;
  readonly angle: number;
  readonly score: number;
  /** Mốc bấm khóa góc; đồng hồ lực chạy từ đây. */
  readonly lockedAtMs: number;
}

const MAX_ANGLE = 12;
const MAX_POWER = 100;
const THROW_COUNT = 3;
const MS_PER_POWER = { normal: 20, easy: 40 };
const TOLERANCE = { normal: { angle: 1, power: 8 }, easy: { angle: 2, power: 15 } };

export function throwConTolerance(easy: boolean): { angle: number; power: number } {
  return { ...(easy ? TOLERANCE.easy : TOLERANCE.normal) };
}

function requireElapsed(elapsedMs: number): void {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    throw new RangeError('elapsedMs must be a non-negative finite number');
  }
}

function isOver(state: ThrowConState, elapsedMs: number): boolean {
  requireElapsed(elapsedMs);
  return elapsedMs >= createRound(THROW_CON_CONFIG, { easy: state.easy }).limitMs;
}

export function throwConThrows(seed: number): readonly ThrowConTarget[] {
  let next = seed >>> 0;
  const roll = (): number => {
    const step = nextRandom(next);
    next = step.seed;
    return step.value;
  };
  return Array.from({ length: THROW_COUNT }, () => {
    // tại sao: luôn lệch quá dung sai dễ nên phải ngắm; lực cách mép để cả hai chế độ đều với tới.
    const magnitude = 3 + Math.floor(roll() * 8);
    const sign = roll() < 0.5 ? -1 : 1;
    return { startAngle: sign * magnitude, targetPower: 20 + Math.floor(roll() * 61) };
  });
}

export function createThrowCon(options: {
  easy: boolean;
  throws: readonly ThrowConTarget[];
}): ThrowConState {
  const { easy, throws } = options;
  return {
    easy,
    throws,
    phase: 'aim',
    throwIndex: 0,
    angle: throws[0]!.startAngle,
    score: 0,
    lockedAtMs: 0,
  };
}

export function moveThrowCon(
  state: ThrowConState,
  direction: 1 | -1,
  elapsedMs: number,
): ThrowConState {
  const over = isOver(state, elapsedMs);
  if (direction !== 1 && direction !== -1) throw new RangeError('direction must be 1 or -1');
  if (over || state.phase !== 'aim') return state;
  const angle = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, state.angle + direction));
  return { ...state, angle };
}

/** Lực 0 -> 100 -> 0 lặp lại; null khi chưa khóa góc hoặc đã xong. */
export function throwConPower(state: ThrowConState, elapsedMs: number): number | null {
  requireElapsed(elapsedMs);
  if (state.phase !== 'power') return null;
  const msPerPower = state.easy ? MS_PER_POWER.easy : MS_PER_POWER.normal;
  const units =
    Math.floor(Math.max(0, elapsedMs - state.lockedAtMs) / msPerPower) % (2 * MAX_POWER);
  return units <= MAX_POWER ? units : 2 * MAX_POWER - units;
}

export function pressThrowCon(state: ThrowConState, elapsedMs: number): ThrowConState {
  if (isOver(state, elapsedMs) || state.phase === 'done') return state;
  if (state.phase === 'aim') return { ...state, phase: 'power', lockedAtMs: elapsedMs };
  const power = throwConPower(state, elapsedMs)!;
  const tolerance = throwConTolerance(state.easy);
  const hit =
    Math.abs(state.angle) <= tolerance.angle &&
    Math.abs(power - state.throws[state.throwIndex]!.targetPower) <= tolerance.power;
  const score = state.score + (hit ? 1 : 0);
  const throwIndex = state.throwIndex + 1;
  if (throwIndex >= state.throws.length) return { ...state, phase: 'done', throwIndex, score };
  return {
    ...state,
    phase: 'aim',
    throwIndex,
    angle: state.throws[throwIndex]!.startAngle,
    score,
  };
}

export function throwConScore(state: ThrowConState): number {
  return state.score;
}
