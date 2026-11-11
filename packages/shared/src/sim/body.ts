import type { DifficultyParams, RideLimits, SimInput, SimState } from './types.ts';

export function applyBody(
  state: SimState,
  input: SimInput,
  difficulty: DifficultyParams,
): { state: SimState; exhausted: boolean } {
  void state;
  void input;
  void difficulty;
  throw new Error('not implemented');
}

export function eat(
  state: SimState,
  food: { satiety: number; hydration: number; stamina: number; specialty: boolean },
): SimState {
  void state;
  void food;
  throw new Error('not implemented');
}

export function rideLimits(state: SimState): RideLimits {
  void state;
  throw new Error('not implemented');
}
