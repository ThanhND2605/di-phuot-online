import type { DifficultyParams, SimEvent, SimInput, SimState } from './types.ts';

export function stepSim(
  state: SimState,
  input: SimInput,
  difficulty: DifficultyParams,
): { state: SimState; events: SimEvent[] } {
  void [state, input, difficulty];
  throw new Error('not implemented');
}

export function createInitialState(
  difficulty: DifficultyParams,
  seed: number,
  startWeekday: number,
): SimState {
  void [difficulty, seed, startWeekday];
  throw new Error('not implemented');
}
