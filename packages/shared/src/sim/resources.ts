import type { DifficultyParams, SimInput, SimResult, SimState } from './types.ts';

export function advanceClock(clockMin: number, realDtS: number): number {
  void clockMin;
  void realDtS;
  throw new Error('not implemented');
}

export function timeOfDay(clockMin: number): { day: number; hour: number; minute: number } {
  void clockMin;
  throw new Error('not implemented');
}

export function isNight(clockMin: number): boolean {
  void clockMin;
  throw new Error('not implemented');
}

export function weekday(state: Pick<SimState, 'clockMin' | 'startWeekday'>): number {
  void state;
  throw new Error('not implemented');
}

export function minutesUntil(clockMin: number, targetMinuteOfDay: number): number {
  void clockMin;
  void targetMinuteOfDay;
  throw new Error('not implemented');
}

export function fuelUsedL(input: SimInput, difficulty: DifficultyParams): number {
  void input;
  void difficulty;
  throw new Error('not implemented');
}

export function applyFuel(
  state: SimState,
  input: SimInput,
  difficulty: DifficultyParams,
): { state: SimState; outOfFuel: boolean } {
  void state;
  void input;
  void difficulty;
  throw new Error('not implemented');
}

export function spend(state: SimState, amountVnd: number): SimResult {
  void state;
  void amountVnd;
  throw new Error('not implemented');
}

export function refuel(state: SimState, liters: number, pricePerL: number): SimResult {
  void state;
  void liters;
  void pricePerL;
  throw new Error('not implemented');
}

export function callRescue(state: SimState, priceVnd: number): SimResult {
  void state;
  void priceVnd;
  throw new Error('not implemented');
}
