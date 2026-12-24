import type { Quest, QuestCargo } from '../quest/types.ts';
import { createRound, type MiniGameConfig } from './session.ts';

export const PACKING_CONFIG: MiniGameConfig = {
  gameId: 'packing',
  durationMs: 40_000,
  easyTimeScale: 1.5,
  passScore: 2,
  goodScore: 3,
  maxScore: 3,
};

export const PACKING_COLUMNS = 4;
export const PACKING_ROWS = 4;
export const PACKING_BONUS_VND = 10_000;

export interface PackingPiece {
  readonly id: string;
  readonly weightKg: number;
  readonly column: number;
  readonly width: number;
  readonly height: number;
}

export interface PlacedPiece extends PackingPiece {
  readonly row: number;
}

export type PackingPhase = 'placing' | 'done';

export interface PackingState {
  readonly easy: boolean;
  readonly cargo: readonly QuestCargo[];
  readonly placed: readonly PlacedPiece[];
  readonly phase: PackingPhase;
  readonly index: number;
  readonly column: number;
  readonly turned: boolean;
}

const TOLERANCE = {
  normal: { good: 0.25, pass: 0.75 },
  easy: { good: 0.5, pass: 1 },
};
const MIDDLE = PACKING_COLUMNS / 2;

export function packingTolerance(easy: boolean): { good: number; pass: number } {
  return { ...(easy ? TOLERANCE.easy : TOLERANCE.normal) };
}

export function questPackingCargo(quest: Quest): QuestCargo[] {
  return quest.steps.flatMap((step) => (step.type === 'deliver' ? step.cargo : []));
}

function requireElapsed(elapsedMs: number): void {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    throw new RangeError('elapsedMs must be a non-negative finite number');
  }
}

function isOver(state: PackingState, elapsedMs: number): boolean {
  requireElapsed(elapsedMs);
  return elapsedMs >= createRound(PACKING_CONFIG, { easy: state.easy }).limitMs;
}

function upright(cargo: QuestCargo): { width: number; height: number } {
  // Hàng cồng kềnh rộng 2 cột và cao theo số ô giá đèo, cộng một ô đệm.
  return cargo.size === 'small' ? { width: 1, height: 2 } : { width: 2, height: cargo.slots + 1 };
}

function shape(state: PackingState): { width: number; height: number } | null {
  const cargo = state.cargo[state.index];
  if (state.phase === 'done' || cargo === undefined) return null;
  const { width, height } = upright(cargo);
  return state.turned ? { width: height, height: width } : { width, height };
}

export function createPacking(options: {
  easy: boolean;
  cargo: readonly QuestCargo[];
}): PackingState {
  if (options.cargo.length === 0) throw new RangeError('cargo must not be empty');
  return {
    easy: options.easy,
    cargo: [...options.cargo],
    placed: [],
    phase: 'placing',
    index: 0,
    column: 0,
    turned: false,
  };
}

export function packingPiece(state: PackingState): PackingPiece | null {
  const size = shape(state);
  const cargo = state.cargo[state.index];
  if (size === null || cargo === undefined) return null;
  return { id: cargo.id, weightKg: cargo.weightKg, column: state.column, ...size };
}

export function movePacking(
  state: PackingState,
  direction: 1 | -1,
  elapsedMs: number,
): PackingState {
  const over = isOver(state, elapsedMs);
  if (direction !== 1 && direction !== -1) throw new RangeError('direction must be 1 or -1');
  const size = shape(state);
  if (over || size === null) return state;
  const column = Math.max(0, Math.min(PACKING_COLUMNS - size.width, state.column + direction));
  return { ...state, column };
}

export function rotatePacking(state: PackingState, elapsedMs: number): PackingState {
  const over = isOver(state, elapsedMs);
  const cargo = state.cargo[state.index];
  if (over || state.phase === 'done' || cargo === undefined) return state;
  const { width, height } = upright(cargo);
  const turned = !state.turned;
  // Xoay sát mép phải sẽ tràn ra ngoài nên đẩy lại vào trong.
  const column = Math.min(state.column, PACKING_COLUMNS - (turned ? height : width));
  return { ...state, turned, column };
}

export function dropPacking(state: PackingState, elapsedMs: number): PackingState {
  const over = isOver(state, elapsedMs);
  const piece = packingPiece(state);
  if (over || piece === null) return state;
  const row = state.placed
    .filter(
      (other) =>
        other.column < piece.column + piece.width && piece.column < other.column + other.width,
    )
    .reduce((top, other) => Math.max(top, other.row + other.height), 0);
  // Hàng thò khỏi đỉnh giá thì bỏ lại; hàng sau vẫn được xếp.
  const placed =
    row + piece.height > PACKING_ROWS ? state.placed : [...state.placed, { ...piece, row }];
  const index = state.index + 1;
  return {
    ...state,
    placed,
    index,
    column: 0,
    turned: false,
    phase: index >= state.cargo.length ? 'done' : 'placing',
  };
}

/** Độ lệch trọng tâm so với giữa giá, tính theo cột: âm là nặng bên trái. */
export function packingOffset(state: PackingState): number | null {
  if (state.placed.length === 0) return null;
  let kg = 0;
  let moment = 0;
  for (const { weightKg, column, width } of state.placed) {
    kg += weightKg;
    moment += weightKg * (column + width / 2);
  }
  // Trừ trước khi chia để biên dung sai không lệch vì làm tròn.
  return (moment - MIDDLE * kg) / kg;
}

export function packingImbalance(state: PackingState): number | null {
  const offset = packingOffset(state);
  return offset === null ? null : Math.abs(offset);
}

export function packingScore(state: PackingState): number {
  const off = packingImbalance(state);
  if (state.phase !== 'done' || state.placed.length !== state.cargo.length || off === null)
    return 0;
  const tolerance = packingTolerance(state.easy);
  return 1 + (off <= tolerance.pass ? 1 : 0) + (off <= tolerance.good ? 1 : 0);
}
