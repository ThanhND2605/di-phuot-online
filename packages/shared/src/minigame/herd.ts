import { nextRandom } from '../sim/bike.ts';
import { createRound, type MiniGameConfig } from './session.ts';

export const HERD_CONFIG: MiniGameConfig = {
  gameId: 'herd',
  durationMs: 45_000,
  easyTimeScale: 1.3,
  passScore: 4,
  goodScore: 7,
  maxScore: 8,
};

/** Mặt đường nhìn ngang: dê đi từ y = 0 (lề bên này) sang y = roadM; xe chạy dọc lề theo trục x. */
export const HERD_FIELD = { halfWidthM: 6, roadM: 10 } as const;
export const HERD_HORN_COOLDOWN_MS = 500;

export type GoatMode = 'graze' | 'run' | 'startled' | 'across';
export type HerdSteer = -1 | 0 | 1;

export interface Goat {
  readonly x: number;
  readonly y: number;
  readonly driftMps: number;
  readonly mode: GoatMode;
  /** Mốc hết chạy hoặc hết giật mình; vô nghĩa ở hai trạng thái còn lại. */
  readonly untilMs: number;
}

export interface HerdState {
  readonly easy: boolean;
  readonly timeMs: number;
  readonly bikeX: number;
  readonly steer: HerdSteer;
  readonly lastHornMs: number | null;
  readonly goats: readonly Goat[];
  readonly rngSeed: number;
}

// tại sao: bước cố định để cùng một chuỗi thao tác cho cùng kết quả, dù máy chạy 60 hay 2 khung hình/giây.
const STEP_MS = 50;
const BIKE_MPS = 5;
const RUN_MS = 1600;
const RUN_MPS = 2;
const STARTLED_MS = 1200;
const STARTLED_MPS = 3;
const MAX_DRIFT_MPS = 0.5;
const REACH_M = { normal: 1.5, easy: 2.2 };

export function herdReachM(easy: boolean): number {
  return easy ? REACH_M.easy : REACH_M.normal;
}

function requireElapsed(elapsedMs: number): void {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    throw new RangeError('elapsedMs must be a non-negative finite number');
  }
}

const clampX = (x: number): number =>
  Math.max(-HERD_FIELD.halfWidthM, Math.min(HERD_FIELD.halfWidthM, x));

const driftFrom = (value: number): number => (value * 2 - 1) * MAX_DRIFT_MPS;

export function createHerd(options: { easy: boolean; seed: number }): HerdState {
  let rngSeed = options.seed >>> 0;
  const roll = (): number => {
    const next = nextRandom(rngSeed);
    rngSeed = next.seed;
    return next.value;
  };
  const spacing = (2 * HERD_FIELD.halfWidthM) / HERD_CONFIG.maxScore;
  const goats = Array.from({ length: HERD_CONFIG.maxScore }, (_, index): Goat => {
    const x = -HERD_FIELD.halfWidthM + spacing * (index + roll());
    return { x, y: 0, driftMps: driftFrom(roll()), mode: 'graze', untilMs: 0 };
  });
  return { easy: options.easy, timeMs: 0, bikeX: 0, steer: 0, lastHornMs: null, goats, rngSeed };
}

function stepHerd(state: HerdState): HerdState {
  const timeMs = state.timeMs + STEP_MS;
  const dtS = STEP_MS / 1000;
  let { rngSeed } = state;
  const goats = state.goats.map((goat): Goat => {
    if (goat.mode === 'across') return goat;
    if (goat.mode === 'graze') {
      const x = clampX(goat.x + goat.driftMps * dtS);
      // Chạm mép thì quay đầu, để không con nào dồn mãi vào góc.
      const driftMps =
        Math.abs(x) >= HERD_FIELD.halfWidthM
          ? -Math.sign(x) * Math.abs(goat.driftMps)
          : goat.driftMps;
      return { ...goat, x, driftMps };
    }
    const speed = goat.mode === 'run' ? RUN_MPS : -STARTLED_MPS;
    const y = Math.max(0, goat.y + speed * dtS);
    if (y >= HERD_FIELD.roadM) return { ...goat, y: HERD_FIELD.roadM, mode: 'across' };
    if (timeMs < goat.untilMs) return { ...goat, y };
    const next = nextRandom(rngSeed);
    rngSeed = next.seed;
    return { ...goat, y, mode: 'graze', driftMps: driftFrom(next.value) };
  });
  return {
    ...state,
    timeMs,
    bikeX: clampX(state.bikeX + state.steer * BIKE_MPS * dtS),
    goats,
    rngSeed,
  };
}

export function advanceHerd(state: HerdState, elapsedMs: number): HerdState {
  requireElapsed(elapsedMs);
  const endMs = Math.min(elapsedMs, createRound(HERD_CONFIG, { easy: state.easy }).limitMs);
  let next = state;
  while (next.timeMs + STEP_MS <= endMs && !herdDone(next)) next = stepHerd(next);
  return next;
}

export function steerHerd(state: HerdState, steer: HerdSteer, elapsedMs: number): HerdState {
  if (steer !== -1 && steer !== 0 && steer !== 1) throw new RangeError('steer must be -1, 0 or 1');
  const now = advanceHerd(state, elapsedMs);
  return now.steer === steer ? now : { ...now, steer };
}

export function herdHornReady(state: HerdState): boolean {
  return state.lastHornMs === null || state.timeMs - state.lastHornMs >= HERD_HORN_COOLDOWN_MS;
}

/** Dê đứng trước xe thì chạy tới; dê đang chạy mà nghe còi nữa thì giật mình lùi lại. */
export function honkHerd(state: HerdState, elapsedMs: number): HerdState {
  const now = advanceHerd(state, elapsedMs);
  if (herdDone(now) || !herdHornReady(now)) return now;
  const reachM = herdReachM(now.easy);
  const goats = now.goats.map((goat): Goat => {
    if (Math.abs(goat.x - now.bikeX) > reachM) return goat;
    if (goat.mode === 'graze') return { ...goat, mode: 'run', untilMs: now.timeMs + RUN_MS };
    // Chế độ dễ không phạt bấm vội.
    if (goat.mode === 'run' && !now.easy)
      return { ...goat, mode: 'startled', untilMs: now.timeMs + STARTLED_MS };
    return goat;
  });
  return { ...now, goats, lastHornMs: now.timeMs };
}

export function herdScore(state: HerdState): number {
  return state.goats.filter((goat) => goat.mode === 'across').length;
}

export function herdDone(state: HerdState): boolean {
  return herdScore(state) === state.goats.length;
}
