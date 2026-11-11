import { create } from 'zustand';
import type { DifficultyId, RideLimits, SimEvent, SimState } from '@phuot/shared';

export type TimedSimEvent = { event: SimEvent; clockMin: number };

export interface GameSnapshot {
  sim: SimState;
  difficultyId: DifficultyId;
  speedKmh: number;
  km: number;
  limits: RideLimits;
  recentEvents: readonly TimedSimEvent[];
}

// No ride exists during loading or in fly mode. SimSession owns publication cadence.
export const useGameStore = create<GameSnapshot | null>(() => null);
