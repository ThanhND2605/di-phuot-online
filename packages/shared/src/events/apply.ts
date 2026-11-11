import { clamp } from '../math/clamp.ts';
import { addItem, hasItem, removeItem } from '../prep/logic.ts';
import type { Inventory, ItemDef, ItemId, PackLimits } from '../prep/types.ts';
import { repairWithKit } from '../sim/bike.ts';
import { eat } from '../sim/body.ts';
import { stepSim } from '../sim/step.ts';
import { SIM_CONSTANTS, TIME_SCALE } from '../sim/types.ts';
import type { DifficultyParams, SimState } from '../sim/types.ts';
import type { Choice, EventDef } from './schema.ts';

// tại sao: các mức cơ thể là phần trăm; wait đổi phút game sang giây thực cho stepSim.
const MAX_METER = 100;
const SECONDS_PER_MINUTE = 60;

export type ChoiceLock = { reason: 'missingItem'; item: ItemId } | { reason: 'insufficientFunds' };
export type AvailableChoice = Choice & { locked?: ChoiceLock };
export type ApplyChoiceResult =
  | { ok: true; state: SimState; inventory: Inventory }
  | { ok: false; reason: 'missingItem' | 'insufficientFunds' };

function choiceLock(choice: Choice, state: SimState, inventory: Inventory): ChoiceLock | undefined {
  for (const item of choice.requires ?? []) {
    if (!hasItem(inventory, item)) return { reason: 'missingItem', item };
  }
  // tại sao: người chơi phải có đủ tiền trả trước, không vay từ thưởng của lựa chọn.
  const cost = choice.effects.reduce(
    (sum, effect) => sum + (effect.type === 'money' ? Math.max(0, -effect.delta) : 0),
    0,
  );
  return cost > state.moneyVnd ? { reason: 'insufficientFunds' } : undefined;
}

export function availableChoices(
  def: EventDef,
  state: SimState,
  inventory: Inventory,
): AvailableChoice[] {
  return def.choices.map((choice) => {
    const locked = choiceLock(choice, state, inventory);
    return locked === undefined ? { ...choice } : { ...choice, locked };
  });
}

export function applyChoice(
  state: SimState,
  inventory: Inventory,
  choice: Choice,
  difficulty: DifficultyParams,
  catalog: readonly ItemDef[],
  limits: PackLimits,
): ApplyChoiceResult {
  const locked = choiceLock(choice, state, inventory);
  if (locked !== undefined) return { ok: false, reason: locked.reason };
  let nextState = state;
  let nextInventory = inventory;
  for (const effect of choice.effects) {
    switch (effect.type) {
      case 'money':
        nextState = { ...nextState, moneyVnd: nextState.moneyVnd + effect.delta };
        break;
      case 'stamina':
      case 'satiety':
      case 'hydration':
        // tại sao: eat chỉ nhận dinh dưỡng không âm; mức giảm vẫn cần kẹp về phần trăm hợp lệ.
        nextState =
          effect.delta >= 0
            ? eat(nextState, {
                stamina: 0,
                satiety: 0,
                hydration: 0,
                specialty: false,
                [effect.type]: effect.delta,
              })
            : {
                ...nextState,
                [effect.type]: clamp(nextState[effect.type] + effect.delta, 0, MAX_METER),
              };
        break;
      case 'fuel':
        nextState = {
          ...nextState,
          fuelL: clamp(nextState.fuelL + effect.delta, 0, SIM_CONSTANTS.tankL),
        };
        break;
      case 'wait':
        nextState = stepSim(
          nextState,
          {
            realDtS: (effect.minutes * SECONDS_PER_MINUTE) / TIME_SCALE,
            activity: effect.activity,
            distanceM: 0,
            speedKmh: 0,
            grade: 0,
            brake: 0,
            roadRoughness: 0,
            raining: false,
            hasRaincoat: false,
            loadKg: 0,
          },
          difficulty,
        ).state;
        break;
      case 'consumeItem':
        if (!hasItem(nextInventory, effect.item)) return { ok: false, reason: 'missingItem' };
        nextInventory = removeItem(nextInventory, effect.item);
        break;
      case 'gainItem': {
        const added = addItem(nextInventory, effect.item, catalog, limits);
        if (added.ok) nextInventory = added.inventory;
        break;
      }
      case 'repair': {
        const repaired = repairWithKit(nextState, effect.fault);
        if (repaired.ok) nextState = repaired.state;
        break;
      }
    }
  }
  return { ok: true, state: nextState, inventory: nextInventory };
}
