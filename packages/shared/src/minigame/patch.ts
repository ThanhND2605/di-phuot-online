import { createRound, type MiniGameConfig } from './session.ts';

export const PATCH_CONFIG: MiniGameConfig = {
  gameId: 'patch',
  durationMs: 26_000,
  easyTimeScale: 1.5,
  passScore: 2,
  goodScore: 3,
  maxScore: 3,
};

export type LeakZone = 1 | 2 | 3;
export type PatchPhase = 'dip' | 'find' | 'glue' | 'pump-ready' | 'pumping' | 'done';
export type PatchPressure = 'under' | 'ok' | 'over';

export interface PatchState {
  readonly easy: boolean;
  readonly leakZone: LeakZone;
  readonly phase: PatchPhase;
  readonly score: number;
  readonly missed: boolean;
  readonly pumpStartedMs: number | null;
}

export interface PatchPumpWindow {
  readonly startMs: number;
  readonly endMs: number;
}

// tại sao: khoảng này tính từ lúc bắt đầu bơm; chế độ dễ nới cả hai đầu.
const PUMP_WINDOW = {
  normal: { startMs: 1500, endMs: 2500 },
  easy: { startMs: 1200, endMs: 2800 },
};

export function patchPumpWindow(easy: boolean): PatchPumpWindow {
  return easy ? PUMP_WINDOW.easy : PUMP_WINDOW.normal;
}

function requireElapsed(elapsedMs: number): void {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    throw new RangeError('elapsedMs must be a non-negative finite number');
  }
}

// tại sao: mọi thao tác đi chung một cửa, sai bước hoặc hết giờ thì không đổi gì.
function act(
  state: PatchState,
  elapsedMs: number,
  phase: PatchPhase,
  change: () => Partial<PatchState>,
): PatchState {
  requireElapsed(elapsedMs);
  const { limitMs } = createRound(PATCH_CONFIG, { easy: state.easy });
  if (elapsedMs >= limitMs || state.phase !== phase) return state;
  return { ...state, ...change() };
}

export function createPatch(options: { easy: boolean; leakZone: LeakZone }): PatchState {
  const { easy, leakZone } = options;
  return { easy, leakZone, phase: 'dip', score: 0, missed: false, pumpStartedMs: null };
}

export function dipTube(state: PatchState, elapsedMs: number): PatchState {
  return act(state, elapsedMs, 'dip', () => ({ phase: 'find' }));
}

// tại sao: đoán sai vẫn được thử lại nhưng mất điểm tìm, để bấm dò cả ba chỗ không được thưởng.
export function pickLeak(state: PatchState, zone: LeakZone, elapsedMs: number): PatchState {
  return act(state, elapsedMs, 'find', () =>
    zone === state.leakZone
      ? { phase: 'glue', score: state.score + (state.missed ? 0 : 1) }
      : { missed: true },
  );
}

export function gluePatch(state: PatchState, elapsedMs: number): PatchState {
  return act(state, elapsedMs, 'glue', () => ({ phase: 'pump-ready', score: state.score + 1 }));
}

export function startPump(state: PatchState, elapsedMs: number): PatchState {
  return act(state, elapsedMs, 'pump-ready', () => ({
    phase: 'pumping',
    pumpStartedMs: elapsedMs,
  }));
}

// tại sao: trả về mức bằng tên để UI ghi chữ, người chơi không phải dựa vào màu hay tiếng.
export function patchPressure(state: PatchState, elapsedMs: number): PatchPressure {
  requireElapsed(elapsedMs);
  if (state.pumpStartedMs === null) return 'under';
  const heldMs = elapsedMs - state.pumpStartedMs;
  const { startMs, endMs } = patchPumpWindow(state.easy);
  if (heldMs < startMs) return 'under';
  return heldMs <= endMs ? 'ok' : 'over';
}

export function stopPump(state: PatchState, elapsedMs: number): PatchState {
  return act(state, elapsedMs, 'pumping', () => ({
    phase: 'done',
    score: state.score + (patchPressure(state, elapsedMs) === 'ok' ? 1 : 0),
  }));
}

export function patchScore(state: PatchState): number {
  return state.score;
}
