import { requireRange } from '../sim/validate.ts';
import type { HerdSpawn } from './placement.ts';

// Far enough to stop from full speed, near enough for the rider to see them set off.
export const CROSSING_NOTICE_M = 90;
export const CROSSING_ROAD_HALF_M = 3.5;

const COLUMNS = 3;
const WALK_MPS = 0.9;
const HORN_MUL = 1.8;
const HORN_S = 3;
const ROW_DELAY_M = 0.8;
const SKEW_M = 0.2;
const GAIT = {
  goat: { firstRowM: 4.6, rowM: 1.4, columnM: 1.2, halfBodyM: 0.5 },
  buffalo: { firstRowM: 5.2, rowM: 2.2, columnM: 1.7, halfBodyM: 1 },
} as const;
const MAX_HERD = 8;
const MAX_ROWS = Math.ceil(MAX_HERD / COLUMNS);
/** Ground a waiting or departed herd can cover, measured from the centreline. */
export const HERD_REACH_M =
  GAIT.buffalo.firstRowM + (MAX_ROWS - 1) * GAIT.buffalo.rowM + GAIT.buffalo.halfBodyM;
export const HERD_HALF_ALONG_M = GAIT.buffalo.columnM + SKEW_M + GAIT.buffalo.halfBodyM;

export interface CrossingState {
  readonly herd: HerdSpawn;
  readonly phase: 'waiting' | 'crossing' | 'done';
  /** Metres walked by the leading row. */
  readonly walkedM: number;
  /** Seconds of hurry left from the last horn. */
  readonly hurryS: number;
}
export interface CrossingInput {
  dtS: number;
  /** Along the road; negative once the rider has passed. */
  riderAheadM: number;
  horn: boolean;
}

function shape(herd: HerdSpawn) {
  const gait = GAIT[herd.kind];
  const rows = Math.ceil(herd.count / COLUMNS);
  return { gait, rows, acrossM: 2 * gait.firstRowM + (rows - 1) * gait.rowM };
}

export function createCrossing(herd: HerdSpawn): CrossingState {
  return { herd, phase: 'waiting', walkedM: 0, hurryS: 0 };
}

export function stepCrossing(state: CrossingState, input: CrossingInput): CrossingState {
  const { dtS, riderAheadM, horn } = input;
  requireRange('dtS', dtS);
  requireRange('riderAheadM', riderAheadM, -Infinity);
  if (state.phase === 'done') return state;
  if (state.phase === 'waiting' && (riderAheadM < 0 || riderAheadM > CROSSING_NOTICE_M)) {
    return state;
  }
  const hurryS = horn ? HORN_S : state.hurryS;
  const hurriedS = Math.min(dtS, hurryS);
  const { rows, acrossM } = shape(state.herd);
  const totalM = acrossM + (rows - 1) * ROW_DELAY_M;
  const walkedM = Math.min(totalM, state.walkedM + WALK_MPS * (dtS + hurriedS * (HORN_MUL - 1)));
  return {
    herd: state.herd,
    phase: walkedM >= totalM ? 'done' : 'crossing',
    walkedM,
    hurryS: hurryS - hurriedS,
  };
}

/** Lateral is positive right of increasing distM; along is relative to the herd's distM. */
export function crossingAnimals(state: CrossingState): { lateralM: number; alongM: number }[] {
  const { herd, walkedM } = state;
  const { gait, acrossM } = shape(herd);
  return Array.from({ length: herd.count }, (_, i) => {
    const row = Math.floor(i / COLUMNS);
    // Rows leave in order and stop in order, so their spacing can only ever grow.
    const goneM = Math.max(0, Math.min(acrossM, walkedM - row * ROW_DELAY_M));
    return {
      lateralM: herd.side * (gait.firstRowM + row * gait.rowM - goneM),
      // A slight skew keeps the herd from looking like a parade.
      alongM:
        ((i % COLUMNS) - (COLUMNS - 1) / 2) * gait.columnM + (row % 2 === 0 ? SKEW_M : -SKEW_M),
    };
  });
}

export function crossingBlocks(state: CrossingState): boolean {
  if (state.phase !== 'crossing') return false;
  const edgeM = CROSSING_ROAD_HALF_M + GAIT[state.herd.kind].halfBodyM;
  return crossingAnimals(state).some((animal) => Math.abs(animal.lateralM) < edgeM);
}
