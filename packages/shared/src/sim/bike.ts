import type { DifficultyParams, FaultId, PartId, SimInput, SimResult, SimState } from './types.ts';

export function nextRandom(seed: number): { value: number; seed: number } {
  void seed;
  throw new Error('not implemented');
}

export function failureProbability(
  part: PartId,
  condition: number,
  distanceKm: number,
  brake: number,
  grade: number,
  difficulty: DifficultyParams,
): number {
  void [part, condition, distanceKm, brake, grade, difficulty];
  throw new Error('not implemented');
}

export function applyWear(
  state: SimState,
  input: SimInput,
  difficulty: DifficultyParams,
): SimState {
  void [state, input, difficulty];
  throw new Error('not implemented');
}

export function rollFailures(
  state: SimState,
  input: SimInput,
  difficulty: DifficultyParams,
): { state: SimState; newFaults: FaultId[] } {
  void [state, input, difficulty];
  throw new Error('not implemented');
}

export function repairWithKit(state: SimState, fault: FaultId): SimResult {
  void [state, fault];
  throw new Error('not implemented');
}

export function repairAtShop(state: SimState, fault: FaultId, priceVnd: number): SimResult {
  void [state, fault, priceVnd];
  throw new Error('not implemented');
}
