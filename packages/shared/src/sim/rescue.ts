import type { DifficultyParams, SimState } from './types.ts';

export function applyCliffRescue(
  state: SimState,
  difficulty: DifficultyParams,
  rescue: { minutes: number; priceVnd: number },
): { state: SimState; tripOver: boolean; paidVnd: number } {
  void [state, difficulty, rescue];
  throw new Error('not implemented');
}
