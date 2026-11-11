import type { MotorbikeParams } from '../ride/motorbike.ts';
import type { DifficultyParams, PartId, SimState } from '../sim/types.ts';

export type ItemId =
  | 'raincoat'
  | 'patch-kit'
  | 'tool-kit'
  | 'fuel-can'
  | 'water'
  | 'dry-food'
  | 'warm-jacket'
  | 'first-aid'
  | 'power-bank'
  | 'camera';

export interface ItemDef {
  id: ItemId;
  priceVnd: number;
  volumeL: number;
  weightKg: number;
  maxCount: number;
  consumable: boolean;
}

export type Inventory = Partial<Record<ItemId, number>>;
export interface PackLimits {
  volumeL: number;
  weightKg: number;
}
export interface BikeOption {
  id: 'wave' | 'exciter' | 'xr150';
  rentalVnd: number;
  params: MotorbikeParams;
  fuelMul: number;
  wearMul: number;
}
export type MaintenancePrices = Record<PartId, number>;
export interface PackTotals {
  volumeL: number;
  weightKg: number;
  priceVnd: number;
  count: number;
}
export type AddItemResult =
  | { ok: true; inventory: Inventory }
  | { ok: false; reason: 'unknownItem' | 'maxCount' | 'overVolume' | 'overWeight' };
export interface FinalizePrepInput {
  difficulty: DifficultyParams;
  seed: number;
  startWeekday: number;
  bike: BikeOption;
  maintain: PartId[];
  inventory: Inventory;
  catalog: readonly ItemDef[];
  limits: PackLimits;
  maintenancePrices: MaintenancePrices;
}
export type FinalizePrepResult =
  | {
      ok: true;
      state: SimState;
      inventory: Inventory;
      loadKg: number;
      difficulty: DifficultyParams;
      params: MotorbikeParams;
    }
  | { ok: false; reason: 'overVolume' | 'overWeight' | 'unknownItem' | 'insufficientFunds' };
export type UseItemResult =
  | { ok: true; state: SimState; inventory: Inventory }
  | { ok: false; reason: 'notInBag' | 'notUsable' | 'notFaulted' | 'tankFull' };
