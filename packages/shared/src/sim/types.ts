import { z } from 'zod';
import { SPEED_SCALE } from '../ride/motorbike.ts';

export type Activity = 'riding' | 'idle' | 'resting' | 'sleeping';
export type PartId = 'tyre' | 'brake' | 'chain' | 'oil';
export type FaultId = 'flatTyre' | 'brakeFade' | 'brokenChain' | 'overheat';
export type InjuryLevel = 'none' | 'injured' | 'severe';
export type DifficultyId = 'relaxed' | 'phuot' | 'real';

export interface BikeCondition {
  tyre: number;
  brake: number;
  chain: number;
  oil: number;
}

export interface SimState {
  injury?: InjuryLevel;
  clockMin: number;
  startWeekday: number;
  fuelL: number;
  stamina: number;
  satiety: number;
  hydration: number;
  bike: BikeCondition;
  faults: FaultId[];
  moneyVnd: number;
  rngSeed: number;
  odometerM: number;
}

export interface SimInput {
  realDtS: number;
  distanceM: number;
  speedKmh: number;
  grade: number;
  brake: number;
  roadRoughness: number;
  raining: boolean;
  hasRaincoat: boolean;
  activity: Activity;
  loadKg: number;
  coldStaminaMul?: number;
}

export interface DifficultyParams {
  id: DifficultyId;
  fuelMul: number;
  staminaMul: number;
  hungerMul: number;
  wearMul: number;
  failureMul: number;
  fuelCanRunOut: boolean;
  failuresEnabled: boolean;
  fastTravel: boolean;
  startMoneyVnd: number;
}

export type SimEvent =
  { type: 'outOfFuel' } | { type: 'exhausted' } | { type: 'breakdown'; fault: FaultId };

export interface RideLimits {
  maxSpeedKmh: number;
  brakeMul: number;
  steerShake: number;
  visionBlur: number;
}

export type SimResult =
  | { ok: true; state: SimState }
  | { ok: false; reason: 'insufficientFunds' | 'notFaulted' | 'tankFull' };

export const TIME_SCALE = SPEED_SCALE;

export const SIM_CONSTANTS = {
  tankL: 4,
  baseFuelLPer100Km: 2.7,
  relaxedFuelFloorL: 0.4,
  pushSpeedKmh: 4,
  startClockMin: 420,
  nightStartMin: 1110,
  nightEndMin: 330,
  rescueFuelL: 1,
} as const;

const DifficultyIdSchema = z.enum(['relaxed', 'phuot', 'real']);
const NonnegativeFiniteSchema = z.number().finite().nonnegative();

export const DifficultyParamsSchema = z.object({
  id: DifficultyIdSchema,
  fuelMul: NonnegativeFiniteSchema,
  staminaMul: NonnegativeFiniteSchema,
  hungerMul: NonnegativeFiniteSchema,
  wearMul: NonnegativeFiniteSchema,
  failureMul: NonnegativeFiniteSchema,
  fuelCanRunOut: z.boolean(),
  failuresEnabled: z.boolean(),
  fastTravel: z.boolean(),
  startMoneyVnd: z.number().finite().int().nonnegative(),
});

export function parseDifficultyParams(input: unknown): DifficultyParams {
  const result = DifficultyParamsSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid difficulty params: ${details}`);
  }
  return result.data;
}
