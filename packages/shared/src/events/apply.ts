import type { Inventory, ItemDef, ItemId, PackLimits } from '../prep/types.ts';
import type { DifficultyParams, SimState } from '../sim/types.ts';
import type { Choice, EventDef } from './schema.ts';

export type ChoiceLock = { reason: 'missingItem'; item: ItemId } | { reason: 'insufficientFunds' };
export type AvailableChoice = Choice & { locked?: ChoiceLock };
export type ApplyChoiceResult =
  | { ok: true; state: SimState; inventory: Inventory }
  | { ok: false; reason: 'missingItem' | 'insufficientFunds' };

export function availableChoices(
  def: EventDef,
  state: SimState,
  inventory: Inventory,
): AvailableChoice[] {
  void [def, state, inventory];
  throw new Error('Not implemented: availableChoices');
}

export function applyChoice(
  state: SimState,
  inventory: Inventory,
  choice: Choice,
  difficulty: DifficultyParams,
  catalog: readonly ItemDef[],
  limits: PackLimits,
): ApplyChoiceResult {
  void [state, inventory, choice, difficulty, catalog, limits];
  throw new Error('Not implemented: applyChoice');
}
