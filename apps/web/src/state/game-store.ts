import type { SimSession } from '../ride/sim-session';
import type { Inventory, Poi, RouteStop } from '@phuot/shared';
import { create } from 'zustand';
import type { DifficultyId, RideLimits, SimEvent, SimState } from '@phuot/shared';

export type TimedSimEvent = { event: SimEvent; clockMin: number };

export interface GameSnapshot {
  session: SimSession;
  preparing: boolean;
  backpack: boolean;
  inventory: Inventory;
  seed: number;
  upcomingPoi: Poi | undefined;
  nearbyPoi: Poi | undefined;
  nearbyStop: RouteStop | undefined;
  menu: Poi | RouteStop | undefined;
  sim: SimState;
  difficultyId: DifficultyId;
  speedKmh: number;
  km: number;
  limits: RideLimits;
  recentEvents: readonly TimedSimEvent[];
}

// No ride exists during loading or in fly mode. SimSession owns publication cadence.
export const useGameStore = create<GameSnapshot | null>(() => null);
