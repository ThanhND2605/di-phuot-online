import type { DifficultyParams, SimEvent, SimResult, SimState } from '../sim/types.ts';

export type AlongRoute = { distM: number; offsetM: number };

export function nearestPoi<T extends AlongRoute>(
  pois: readonly T[],
  distM: number,
  maxAlongM = 80,
): T | undefined {
  void [pois, distM, maxAlongM];
  throw new Error('not implemented');
}

export function stopAt<T extends { distM: number }>(
  stops: readonly T[],
  distM: number,
  radiusM = 200,
): T | undefined {
  void [stops, distM, radiusM];
  throw new Error('not implemented');
}

export function nextStop<T extends { distM: number }>(
  stops: readonly T[],
  distM: number,
  radiusM = 200,
): T | undefined {
  void [stops, distM, radiusM];
  throw new Error('not implemented');
}

export interface MealItem {
  priceVnd: number;
  satiety: number;
  hydration: number;
  stamina: number;
  specialty: boolean;
}

export function buyMeal(state: SimState, item: MealItem): SimResult {
  void [state, item];
  throw new Error('not implemented');
}

export function stayOvernight(
  state: SimState,
  priceVnd: number,
  difficulty: DifficultyParams,
  wakeMinuteOfDay = 360,
): SimResult {
  void [state, priceVnd, difficulty, wakeMinuteOfDay];
  throw new Error('not implemented');
}

export function restBreak(
  state: SimState,
  minutes: number,
  difficulty: DifficultyParams,
): SimState {
  void [state, minutes, difficulty];
  throw new Error('not implemented');
}

export type FastTravelResult =
  | { ok: true; state: SimState; arrivedM: number; events: SimEvent[]; interrupted: boolean }
  | { ok: false; reason: 'notAllowed' | 'backward' | 'insufficientFuel' };

export function fastTravel(
  state: SimState,
  fromM: number,
  toM: number,
  points: readonly { distM: number; elevM: number }[],
  difficulty: DifficultyParams,
  opts?: { speedKmh?: number; stepM?: number; loadKg?: number },
): FastTravelResult {
  void [state, fromM, toM, points, difficulty, opts];
  throw new Error('not implemented');
}
