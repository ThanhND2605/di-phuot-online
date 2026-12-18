import type { MotorbikeParams } from '../ride/motorbike.ts';
import { applyBody } from '../sim/body.ts';
import { applyCrashBody } from '../sim/crash.ts';
import type { CrashTier } from '../sim/crash.ts';
import { advanceClock } from '../sim/resources.ts';
import { SIM_CONSTANTS } from '../sim/types.ts';
import type {
  BikeCondition,
  DifficultyParams,
  FaultId,
  SimEvent,
  SimInput,
  SimState,
} from '../sim/types.ts';
import { requireMoney, requireRange } from '../sim/validate.ts';

export type TandemRole = 'driver' | 'passenger';
export type StopService = 'fuel' | 'repair' | 'meal' | 'lodging' | 'rest' | 'first-aid';

export interface BikeShare {
  fuelL: number;
  bike: BikeCondition;
  faults: FaultId[];
}

export const TANDEM_CONSTANTS = {
  passengerStaminaFactor: 0.4,
  passengerBodyKg: 60,
  stoppedSpeedMps: 0.5,
  boardRadiusM: 10,
  swapHintStamina: 30,
  accelFactor: 0.85,
  gradeSpeedFactorMul: 1.3,
} as const;

export function bikeShareOf(state: SimState): BikeShare {
  const { fuelL, bike, faults } = state;
  requireRange('fuelL', fuelL, 0, SIM_CONSTANTS.tankL);
  for (const part of ['tyre', 'brake', 'chain', 'oil'] as const) {
    requireRange(part, bike[part], 0, 100);
  }
  for (const fault of faults) {
    if (!['flatTyre', 'brakeFade', 'brokenChain', 'overheat'].includes(fault)) {
      throw new RangeError('Invalid bike fault');
    }
  }
  // tại sao: bản chia sẻ có thể được giữ qua lần đổi lái, không nên giữ tham chiếu xe nguồn.
  return { fuelL, bike: { ...bike }, faults: [...faults] };
}

export function withBikeShare(state: SimState, share: BikeShare): SimState {
  return { ...state, ...bikeShareOf({ ...state, ...share }) };
}

export function stepPassenger(
  state: SimState,
  input: SimInput,
  difficulty: DifficultyParams,
): { state: SimState; events: SimEvent[] } {
  requireRange('odometerM', state.odometerM);
  const clockMin = advanceClock(state.clockMin, input.realDtS);
  // tại sao: applyBody chỉ dùng staminaMul khi hao thể lực nên nghỉ/ngủ vẫn hồi đầy đủ;
  // giữ đồng hồ đầu bước để phạt ban đêm giống người lái.
  const body = applyBody(state, input, {
    ...difficulty,
    staminaMul: difficulty.staminaMul * TANDEM_CONSTANTS.passengerStaminaFactor,
  });
  return {
    state: { ...body.state, clockMin, odometerM: state.odometerM + input.distanceM },
    events: body.exhausted ? [{ type: 'exhausted' }] : [],
  };
}

export function tandemLoadKg(driverPackKg: number, passengerPackKg: number): number {
  requireRange('driverPackKg', driverPackKg);
  requireRange('passengerPackKg', passengerPackKg);
  const loadKg = driverPackKg + passengerPackKg + TANDEM_CONSTANTS.passengerBodyKg;
  requireRange('loadKg', loadKg);
  return loadKg;
}

export function tandemMotorbikeParams(p: MotorbikeParams): MotorbikeParams {
  for (const field of [
    'maxSpeedMps',
    'accelMps2',
    'brakeDecelMps2',
    'dragDecelMps2',
    'gradeSpeedFactor',
    'steerRateMps',
    'maxLeanRad',
    'leanRatePerS',
  ] as const) {
    requireRange(field, p[field]);
  }
  if (p.maxSpeedMps === 0) throw new RangeError('maxSpeedMps must be positive');
  const gradeSpeedFactor = p.gradeSpeedFactor * TANDEM_CONSTANTS.gradeSpeedFactorMul;
  requireRange('gradeSpeedFactor', gradeSpeedFactor);
  return {
    ...p,
    accelMps2: p.accelMps2 * TANDEM_CONSTANTS.accelFactor,
    gradeSpeedFactor,
  };
}

export function applyPassengerCrash(
  state: SimState,
  tier: CrashTier,
): { state: SimState; recoverMin: number } {
  return applyCrashBody(state, tier);
}

export function isStopped(speedMps: number): boolean {
  requireRange('speedMps', speedMps);
  return speedMps < TANDEM_CONSTANTS.stoppedSpeedMps;
}

export function canSwap(input: {
  speedMps: number;
  partnerConnected: boolean;
  busy: boolean;
}): boolean {
  return isStopped(input.speedMps) && input.partnerConnected && !input.busy;
}

export function canDismount(input: { speedMps: number; busy: boolean }): boolean {
  return isStopped(input.speedMps) && !input.busy;
}

export function canBoard(input: {
  driverSpeedMps: number;
  distanceM: number;
  driverHasPassenger: boolean;
  walkerRentedBike: boolean;
  walkerOnSupportRide: boolean;
}): boolean {
  requireRange('distanceM', input.distanceM);
  return (
    isStopped(input.driverSpeedMps) &&
    input.distanceM <= TANDEM_CONSTANTS.boardRadiusM &&
    !input.driverHasPassenger &&
    !input.walkerRentedBike &&
    !input.walkerOnSupportRide
  );
}

export function suggestSwap(input: { driverStamina: number; passengerStamina: number }): boolean {
  requireRange('driverStamina', input.driverStamina, 0, 100);
  requireRange('passengerStamina', input.passengerStamina, 0, 100);
  return (
    input.driverStamina < TANDEM_CONSTANTS.swapHintStamina &&
    input.passengerStamina > input.driverStamina
  );
}

export function servicePayer(service: StopService): 'driver' | 'self' {
  switch (service) {
    case 'fuel':
    case 'repair':
      return 'driver';
    case 'meal':
    case 'lodging':
    case 'rest':
    case 'first-aid':
      return 'self';
    default:
      throw new RangeError('Invalid stop service');
  }
}

export function canUseService(role: TandemRole, service: StopService): boolean {
  if (role !== 'driver' && role !== 'passenger') throw new RangeError('Invalid tandem role');
  const payer = servicePayer(service);
  return role === 'driver' || payer === 'self';
}

export function splitRental(rentalVnd: number): { firstDriverVnd: number; passengerVnd: number } {
  requireMoney('rentalVnd', rentalVnd);
  requireRange('rentalVnd', rentalVnd, 0, Number.MAX_SAFE_INTEGER);
  const passengerVnd = Math.floor(rentalVnd / 2);
  return { firstDriverVnd: rentalVnd - passengerVnd, passengerVnd };
}
