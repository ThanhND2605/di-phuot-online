import { nextRandom } from '../sim/bike.ts';
import type { MiniGameConfig } from './session.ts';

export const BOAT_CONFIG: MiniGameConfig = {
  gameId: 'boat',
  durationMs: 44_000,
  easyTimeScale: 1.3,
  passScore: 6,
  goodScore: 10,
  maxScore: 12,
};

export const BOAT_RIVER = {
  halfWidthM: 5,
  firstGateM: 20,
  gateSpacingM: 16,
  finishM: 206,
} as const;

export type BoatSteer = -1 | 0 | 1;
export type BoatPass = 'clear' | 'bump';

export interface BoatGate {
  readonly distM: number;
  /** Tâm khe nước trống giữa hai cụm đá. */
  readonly gapX: number;
}

export interface BoatState {
  readonly easy: boolean;
  readonly gates: readonly BoatGate[];
  readonly passes: readonly BoatPass[];
  readonly timeMs: number;
  readonly x: number;
  readonly vx: number;
  readonly steer: BoatSteer;
}

const STEP_MS = 50;
const SPEED_MPS = { normal: 5, easy: 4 };
const TOLERANCE_M = { normal: 1.1, easy: 1.7 };
const SIDE_MPS = 3.5;
// tại sao: thuyền trôi thêm một nhịp sau khi thả tay, cho cảm giác nước chứ không như xe trên đường.
const GLIDE_S = 0.4;
const BUMP_MPS = 2;
const MIN_GAP_X = 1.8;
const GAP_RANGE = 2;

export function boatToleranceM(easy: boolean): number {
  return easy ? TOLERANCE_M.easy : TOLERANCE_M.normal;
}

export function boatDistanceM(state: BoatState): number {
  return (state.timeMs / 1000) * (state.easy ? SPEED_MPS.easy : SPEED_MPS.normal);
}

export function boatGates(seed: number): readonly BoatGate[] {
  let next = seed >>> 0;
  const roll = (): number => {
    const step = nextRandom(next);
    next = step.seed;
    return step.value;
  };
  const sides: number[] = [];
  return Array.from({ length: BOAT_CONFIG.maxScore }, (_, index) => {
    const rolled = roll() < 0.5 ? -1 : 1;
    // Không quá hai khe liền nhau cùng một bên, để đứng yên một chỗ không qua được nhiều.
    const side = sides[index - 1] === rolled && sides[index - 2] === rolled ? -rolled : rolled;
    sides.push(side);
    return {
      distM: BOAT_RIVER.firstGateM + index * BOAT_RIVER.gateSpacingM,
      gapX: side * (MIN_GAP_X + roll() * GAP_RANGE),
    };
  });
}

export function createBoat(options: { easy: boolean; gates: readonly BoatGate[] }): BoatState {
  return { easy: options.easy, gates: options.gates, passes: [], timeMs: 0, x: 0, vx: 0, steer: 0 };
}

function stepBoat(state: BoatState): BoatState {
  const dtS = STEP_MS / 1000;
  const wanted = state.steer * SIDE_MPS;
  let vx = state.vx + (wanted - state.vx) * (dtS / GLIDE_S);
  const rawX = state.x + vx * dtS;
  const x = Math.max(-BOAT_RIVER.halfWidthM, Math.min(BOAT_RIVER.halfWidthM, rawX));
  if (x !== rawX) vx = 0;
  const moved = { ...state, timeMs: state.timeMs + STEP_MS, x, vx };
  const gate = state.gates[state.passes.length];
  if (!gate || boatDistanceM(moved) < gate.distM) return moved;
  const clear = Math.abs(x - gate.gapX) <= boatToleranceM(state.easy);
  return {
    ...moved,
    // Chạm đá chỉ đẩy nhẹ thuyền về phía khe: mất điểm đá đó, không phạt gì thêm.
    vx: clear ? vx : Math.sign(gate.gapX - x) * BUMP_MPS,
    passes: [...state.passes, clear ? 'clear' : 'bump'],
  };
}

export function advanceBoat(state: BoatState, elapsedMs: number): BoatState {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    throw new RangeError('elapsedMs must be a non-negative finite number');
  }
  let next = state;
  while (next.timeMs + STEP_MS <= elapsedMs && !boatDone(next)) next = stepBoat(next);
  return next;
}

export function steerBoat(state: BoatState, steer: BoatSteer, elapsedMs: number): BoatState {
  if (steer !== -1 && steer !== 0 && steer !== 1) throw new RangeError('steer must be -1, 0 or 1');
  const now = advanceBoat(state, elapsedMs);
  return now.steer === steer ? now : { ...now, steer };
}

export function boatScore(state: BoatState): number {
  return state.passes.filter((pass) => pass === 'clear').length;
}

export function boatDone(state: BoatState): boolean {
  return boatDistanceM(state) >= BOAT_RIVER.finishM;
}
