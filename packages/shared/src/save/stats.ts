import type { z } from 'zod';
import type { FaultId } from '../sim/types.ts';
import type { TripStatsSchema } from './schema.ts';

export const FINISH_TOLERANCE_M = 5;
export type TripStats = z.infer<typeof TripStatsSchema>;

export interface TripSummary {
  distanceKm: number;
  gameMinutes: number;
  days: number;
  hours: number;
  minutes: number;
  playMinutes: number;
  breakdowns: number;
  moneyVnd: number;
}

function assertNonnegativeFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be finite and nonnegative`);
  }
}

export function initTripStats(startClockMin: number): TripStats {
  assertNonnegativeFinite(startClockMin, 'startClockMin');
  return { startClockMin, breakdowns: 0, playS: 0, finished: false };
}

export function countNewFaults(prev: readonly FaultId[], next: readonly FaultId[]): number {
  const previous = new Set(prev);
  // Count transitions by ID so repeated entries cannot inflate breakdowns.
  return [...new Set(next)].filter((fault) => !previous.has(fault)).length;
}

export function recordStep(
  stats: TripStats,
  step: { prevFaults: readonly FaultId[]; nextFaults: readonly FaultId[]; playDtS: number },
): TripStats {
  assertNonnegativeFinite(step.playDtS, 'playDtS');
  return {
    ...stats,
    breakdowns: stats.breakdowns + countNewFaults(step.prevFaults, step.nextFaults),
    playS: stats.playS + step.playDtS,
  };
}

export function markFinished(stats: TripStats): TripStats {
  return { ...stats, finished: true };
}

export function isAtFinish(distM: number, routeLengthM: number): boolean {
  assertNonnegativeFinite(distM, 'distM');
  assertNonnegativeFinite(routeLengthM, 'routeLengthM');
  if (routeLengthM === 0) throw new RangeError('routeLengthM must be positive');
  return distM >= routeLengthM - FINISH_TOLERANCE_M;
}

export function tripSummary(
  stats: TripStats,
  sim: { clockMin: number; odometerM: number; moneyVnd: number },
): TripSummary {
  // Check every numeric input, including fields copied directly into the summary.
  if (
    ![
      stats.startClockMin,
      stats.breakdowns,
      stats.playS,
      sim.clockMin,
      sim.odometerM,
      sim.moneyVnd,
    ].every(Number.isFinite)
  ) {
    throw new RangeError('Summary inputs must be finite');
  }
  if (sim.clockMin < stats.startClockMin) {
    throw new RangeError('Clock must not precede the trip start');
  }

  const gameMinutes = Math.floor(sim.clockMin - stats.startClockMin);
  return {
    distanceKm: Math.round(sim.odometerM / 100) / 10,
    gameMinutes,
    days: Math.floor(gameMinutes / 1440),
    hours: Math.floor((gameMinutes % 1440) / 60),
    minutes: gameMinutes % 60,
    playMinutes: Math.round(stats.playS / 60),
    breakdowns: stats.breakdowns,
    moneyVnd: sim.moneyVnd,
  };
}
