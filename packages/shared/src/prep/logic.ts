import type { BikeCondition, DifficultyParams, PartId, SimState } from '../sim/types.ts';
import type {
  AddItemResult,
  BikeOption,
  FinalizePrepInput,
  FinalizePrepResult,
  Inventory,
  ItemDef,
  ItemId,
  MaintenancePrices,
  PackLimits,
  PackTotals,
  UseItemResult,
} from './types.ts';

export function packTotals(inv: Inventory, catalog: readonly ItemDef[]): PackTotals {
  void [inv, catalog];
  throw new Error('not implemented');
}
export function addItem(
  inv: Inventory,
  id: ItemId,
  catalog: readonly ItemDef[],
  limits: PackLimits,
): AddItemResult {
  void [inv, id, catalog, limits];
  throw new Error('not implemented');
}
export function removeItem(inv: Inventory, id: ItemId): Inventory {
  void [inv, id];
  throw new Error('not implemented');
}
export function rentalCondition(seed: number): BikeCondition {
  void seed;
  throw new Error('not implemented');
}
export function maintenanceCost(parts: PartId[], prices: MaintenancePrices): number {
  void [parts, prices];
  throw new Error('not implemented');
}
export function effectiveDifficulty(
  difficulty: DifficultyParams,
  bike: BikeOption,
): DifficultyParams {
  void [difficulty, bike];
  throw new Error('not implemented');
}
export function finalizePrep(input: FinalizePrepInput): FinalizePrepResult {
  void input;
  throw new Error('not implemented');
}
export function useItem(state: SimState, inv: Inventory, id: ItemId): UseItemResult {
  void [state, inv, id];
  throw new Error('not implemented');
}
export function hasItem(inv: Inventory, id: ItemId): boolean {
  void [inv, id];
  throw new Error('not implemented');
}
