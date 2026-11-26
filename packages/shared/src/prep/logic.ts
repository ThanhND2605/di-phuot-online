import { nextRandom, repairWithKit } from '../sim/bike.ts';
import { eat } from '../sim/body.ts';
import { treatInjury } from '../sim/crash.ts';
import { createInitialState } from '../sim/step.ts';
import { SIM_CONSTANTS } from '../sim/types.ts';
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

// tại sao: tách luồng tình trạng xe thuê khỏi luồng hỏng xe trong chuyến đi.
const RENTAL_SEED_SALT = 0x9e3779b9;
// tại sao: xe thuê còn dùng được, với 31 mức nguyên từ 70 đến 100 kể cả hai đầu.
const MIN_RENTAL_CONDITION = 70;
const RENTAL_CONDITION_LEVELS = 31;
const MAX_CONDITION = 100;
// tại sao: thứ tự rút cố định giữ kết quả xe thuê tất định theo hợp đồng.
const RENTAL_PARTS: readonly PartId[] = ['tyre', 'brake', 'chain', 'oil'];
// tại sao: vật phẩm mang theo hồi mức thông thường; eat chịu trách nhiệm kẹp chỉ số.
const ITEM_FOOD = {
  water: { satiety: 0, hydration: 40, stamina: 0, specialty: false },
  'dry-food': { satiety: 25, hydration: 0, stamina: 5, specialty: false },
  'first-aid': { satiety: 0, hydration: 0, stamina: 15, specialty: false },
} as const;
const FUEL_CAN_L = 1;

export function packTotals(inv: Inventory, catalog: readonly ItemDef[]): PackTotals {
  return catalog.reduce(
    (totals, item) => {
      const count = inv[item.id] ?? 0;
      return {
        volumeL: totals.volumeL + count * item.volumeL,
        weightKg: totals.weightKg + count * item.weightKg,
        priceVnd: totals.priceVnd + count * item.priceVnd,
        count: totals.count + count,
      };
    },
    { volumeL: 0, weightKg: 0, priceVnd: 0, count: 0 },
  );
}
export function addItem(
  inv: Inventory,
  id: ItemId,
  catalog: readonly ItemDef[],
  limits: PackLimits,
): AddItemResult {
  const item = catalog.find((entry) => entry.id === id);
  if (!item) return { ok: false, reason: 'unknownItem' };
  const count = inv[id] ?? 0;
  if (count >= item.maxCount) return { ok: false, reason: 'maxCount' };
  const inventory = { ...inv, [id]: count + 1 };
  const totals = packTotals(inventory, catalog);
  if (totals.volumeL > limits.volumeL) return { ok: false, reason: 'overVolume' };
  if (totals.weightKg > limits.weightKg) return { ok: false, reason: 'overWeight' };
  return { ok: true, inventory };
}
export function removeItem(inv: Inventory, id: ItemId): Inventory {
  if (!hasItem(inv, id)) return inv;
  const inventory = { ...inv };
  const count = (inv[id] ?? 0) - 1;
  if (count === 0) delete inventory[id];
  else inventory[id] = count;
  return inventory;
}
export function rentalCondition(seed: number): BikeCondition {
  let rngSeed = (seed ^ RENTAL_SEED_SALT) >>> 0;
  const bike: BikeCondition = { tyre: 0, brake: 0, chain: 0, oil: 0 };
  for (const part of RENTAL_PARTS) {
    const draw = nextRandom(rngSeed);
    rngSeed = draw.seed;
    bike[part] = MIN_RENTAL_CONDITION + Math.floor(draw.value * RENTAL_CONDITION_LEVELS);
  }
  return bike;
}
export function maintenanceCost(parts: PartId[], prices: MaintenancePrices): number {
  return [...new Set(parts)].reduce((sum, part) => sum + prices[part], 0);
}
export function effectiveDifficulty(
  difficulty: DifficultyParams,
  bike: BikeOption,
): DifficultyParams {
  return {
    ...difficulty,
    fuelMul: difficulty.fuelMul * bike.fuelMul,
    wearMul: difficulty.wearMul * bike.wearMul,
  };
}
export function finalizePrep(input: FinalizePrepInput): FinalizePrepResult {
  const {
    difficulty,
    seed,
    startWeekday,
    bike,
    maintain,
    inventory,
    catalog,
    limits,
    maintenancePrices,
  } = input;
  if (Object.keys(inventory).some((id) => !catalog.some((item) => item.id === id))) {
    return { ok: false, reason: 'unknownItem' };
  }
  const totals = packTotals(inventory, catalog);
  if (totals.volumeL > limits.volumeL) return { ok: false, reason: 'overVolume' };
  if (totals.weightKg > limits.weightKg) return { ok: false, reason: 'overWeight' };
  const cost = bike.rentalVnd + maintenanceCost(maintain, maintenancePrices) + totals.priceVnd;
  if (cost > difficulty.startMoneyVnd) return { ok: false, reason: 'insufficientFunds' };
  const condition = rentalCondition(seed);
  for (const part of maintain) condition[part] = MAX_CONDITION;
  return {
    ok: true,
    state: {
      ...createInitialState(difficulty, seed, startWeekday),
      bike: condition,
      moneyVnd: difficulty.startMoneyVnd - cost,
    },
    inventory: { ...inventory },
    loadKg: totals.weightKg,
    difficulty: effectiveDifficulty(difficulty, bike),
    params: { ...bike.params },
  };
}
export function useItem(state: SimState, inv: Inventory, id: ItemId): UseItemResult {
  if (!hasItem(inv, id)) return { ok: false, reason: 'notInBag' };
  let nextState: SimState;
  switch (id) {
    case 'water':
    case 'dry-food':
      nextState = eat(state, ITEM_FOOD[id]);
      break;
    case 'first-aid': {
      const injury = treatInjury(state.injury ?? 'none');
      // tại sao: chữa trước để phần thể lực hồi được hưởng trần mới; save cũ vẫn thiếu injury.
      const treated = injury !== (state.injury ?? 'none') ? { ...state, injury } : state;
      nextState = eat(treated, ITEM_FOOD[id]);
      break;
    }
    case 'fuel-can':
      if (state.fuelL >= SIM_CONSTANTS.tankL) return { ok: false, reason: 'tankFull' };
      nextState = { ...state, fuelL: Math.min(state.fuelL + FUEL_CAN_L, SIM_CONSTANTS.tankL) };
      break;
    case 'patch-kit':
    case 'tool-kit': {
      const fault =
        id === 'patch-kit'
          ? 'flatTyre'
          : state.faults.includes('brokenChain')
            ? 'brokenChain'
            : 'brakeFade';
      const repaired = repairWithKit(state, fault);
      if (!repaired.ok) return { ok: false, reason: 'notFaulted' };
      nextState = repaired.state;
      break;
    }
    default:
      return { ok: false, reason: 'notUsable' };
  }
  return { ok: true, state: nextState, inventory: removeItem(inv, id) };
}
export function hasItem(inv: Inventory, id: ItemId): boolean {
  return (inv[id] ?? 0) > 0;
}
