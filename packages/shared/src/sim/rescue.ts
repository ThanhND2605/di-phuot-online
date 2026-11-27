import { INJURY_MAX_STAMINA } from './crash.ts';
import type { DifficultyParams, SimState } from './types.ts';
import { requireRange } from './validate.ts';

export function applyCliffRescue(
  state: SimState,
  difficulty: DifficultyParams,
  rescue: { minutes: number; priceVnd: number },
): { state: SimState; tripOver: boolean; paidVnd: number } {
  requireRange('minutes', rescue.minutes);
  requireRange('priceVnd', rescue.priceVnd);
  if (!Number.isInteger(rescue.priceVnd)) throw new RangeError('Invalid rescue price');
  requireRange('wearMul', difficulty.wearMul);
  const clockMin = state.clockMin + rescue.minutes;
  // Ending a real-mode trip still consumes rescue time, without charging or
  // changing resources that must remain available to the trip summary.
  if (difficulty.id === 'real' && state.injury === 'severe') {
    return { state: { ...state, clockMin }, tripOver: true, paidVnd: 0 };
  }
  const paidVnd = Math.min(state.moneyVnd, rescue.priceVnd);
  const bike = { ...state.bike };
  for (const part of ['tyre', 'brake', 'chain', 'oil'] as const) {
    bike[part] = Math.max(0, bike[part] - 50 * difficulty.wearMul);
  }
  return {
    state: {
      ...state,
      clockMin,
      moneyVnd: state.moneyVnd - paidVnd,
      bike,
      injury: 'severe',
      stamina: Math.min(state.stamina, INJURY_MAX_STAMINA.severe),
    },
    tripOver: false,
    paidVnd,
  };
}
