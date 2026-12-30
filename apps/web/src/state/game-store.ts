import type { QuestLog } from '@phuot/shared';
import type { QuestNotice } from '../ride/sim-session';
import type { SimSession } from '../ride/sim-session';
import type { Inventory, Poi, RouteStop, EventDef, RoadsideVisit, Weather } from '@phuot/shared';
import { create } from 'zustand';
import type { DifficultyId, HudResource, RideLimits, SimEvent, SimState } from '@phuot/shared';

export type TimedSimEvent = { event: SimEvent; clockMin: number };

export type AutopilotNotice = null | 'unavailableReal' | { kind: 'arrivedStop'; stopId: string };
export type AutopilotOffReason =
  | null
  | 'user'
  | 'pedal'
  | 'stop'
  | 'deadEnd'
  | 'crash'
  | 'fuel'
  | 'cutscene'
  | 'menu'
  | 'tripPrompt'
  | 'offroad'
  | 'paused'
  | 'finished';

export type AutopilotWaiting = '' | 'herd' | 'vehicle';

export interface GameSnapshot {
  questLog: QuestLog;
  questNotice: QuestNotice | null;
  autopilotOn: boolean;
  autopilotNotice: AutopilotNotice;
  autopilotOffReason: AutopilotOffReason;
  autopilotWaiting: AutopilotWaiting;
  session: SimSession;
  event: EventDef | undefined;
  weather: Weather;
  weatherStatus: 'off' | 'loading' | 'used' | 'fallback';
  preparing: boolean;
  backpack: boolean;
  inventory: Inventory;
  seed: number;
  upcomingPoi: Poi | undefined;
  nearbyPoi: Poi | undefined;
  nearbyStop: RouteStop | undefined;
  /** An event that waits beside the road and can be visited now. */
  nearbyEvent: RoadsideVisit | undefined;
  /** The bike is on its way there by itself. */
  visitingEvent: boolean;
  menu: Poi | RouteStop | undefined;
  sim: SimState;
  difficultyId: DifficultyId;
  speedKmh: number;
  km: number;
  dir: 1 | -1;
  limits: RideLimits;
  recentEvents: readonly TimedSimEvent[];
  /** The bike stands: the screen has room for the map, the clock and the wallet. */
  atRest: boolean;
  /** The gauges worth a word right now; all of them at rest. */
  hudShown: readonly HudResource[];
}

// No ride exists during loading or in fly mode. SimSession owns publication cadence.
export const useGameStore = create<GameSnapshot | null>(() => null);
