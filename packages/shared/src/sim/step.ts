import { applyWear, rollFailures } from './bike.ts';
import { applyBody } from './body.ts';
import { advanceClock, applyFuel } from './resources.ts';
import { SIM_CONSTANTS } from './types.ts';
import type { DifficultyParams, SimEvent, SimInput, SimState } from './types.ts';
import { requireMoney, requireRange } from './validate.ts';

function validateDifficulty(difficulty: DifficultyParams): void {
  for (const field of ['fuelMul', 'staminaMul', 'hungerMul', 'wearMul', 'failureMul'] as const) {
    requireRange(field, difficulty[field]);
  }
  requireMoney('startMoneyVnd', difficulty.startMoneyVnd);
}

function validateStartWeekday(startWeekday: number): void {
  requireRange('startWeekday', startWeekday, 0, 6);
  if (!Number.isInteger(startWeekday)) throw new RangeError('startWeekday must be integer');
}

export function stepSim(
  state: SimState,
  input: SimInput,
  difficulty: DifficultyParams,
): { state: SimState; events: SimEvent[] } {
  validateDifficulty(difficulty);
  validateStartWeekday(state.startWeekday);
  requireMoney('moneyVnd', state.moneyVnd);
  requireRange('rngSeed', state.rngSeed, 0, 0xffffffff);
  if (!Number.isInteger(state.rngSeed)) throw new RangeError('rngSeed must be uint32');
  requireRange('odometerM', state.odometerM);

  const clockMin = advanceClock(state.clockMin, input.realDtS);
  const fuel = applyFuel(state, input, difficulty);
  // Đêm/no/nước phải lấy từ đầu bước dù đồng hồ mới đã được tính.
  const body = applyBody(fuel.state, input, difficulty);
  const worn = applyWear({ ...body.state, clockMin }, input, difficulty);
  const failures = rollFailures(worn, input, difficulty);
  const events: SimEvent[] = [];
  if (fuel.outOfFuel) events.push({ type: 'outOfFuel' });
  if (body.exhausted) events.push({ type: 'exhausted' });
  for (const fault of failures.newFaults) events.push({ type: 'breakdown', fault });
  return {
    state: { ...failures.state, odometerM: state.odometerM + input.distanceM },
    events,
  };
}

export function createInitialState(
  difficulty: DifficultyParams,
  seed: number,
  startWeekday: number,
): SimState {
  validateDifficulty(difficulty);
  validateStartWeekday(startWeekday);
  requireRange('seed', seed, -Infinity);
  return {
    clockMin: SIM_CONSTANTS.startClockMin,
    startWeekday,
    fuelL: SIM_CONSTANTS.tankL,
    stamina: 100,
    satiety: 80,
    hydration: 80,
    bike: { tyre: 100, brake: 100, chain: 100, oil: 100 },
    faults: [],
    moneyVnd: difficulty.startMoneyVnd,
    rngSeed: seed >>> 0,
    odometerM: 0,
  };
}
