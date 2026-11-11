import { clamp } from '../math/clamp.ts';
import { SIM_CONSTANTS, TIME_SCALE } from './types.ts';
import type { DifficultyParams, SimInput, SimResult, SimState } from './types.ts';
import { requireMoney, requireRange, validateInput } from './validate.ts';

// tại sao: đổi đơn vị thời gian và khoảng cách trước khi áp dụng tốc độ tiêu hao.
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;
const DAYS_PER_WEEK = 7;
const METERS_PER_KM = 1000;
const FUEL_REFERENCE_KM = 100;
// tại sao: đường bằng ở 40 km/h là điểm tiết kiệm nhất theo hợp đồng.
const ECONOMY_SPEED_KMH = 40;
const SPEED_PENALTY = 0.5;
// tại sao: kẹp ảnh hưởng dốc để xuống dốc vẫn tốn xăng và lên dốc không tăng vô hạn.
const GRADE_FACTOR = 8;
const MIN_GRADE_FACTOR = 0.4;
const MAX_GRADE_FACTOR = 2.5;
// tại sao: mỗi kg balo tăng tiêu hao 0.5%.
const LOAD_FACTOR_PER_KG = 0.005;

export function advanceClock(clockMin: number, realDtS: number): number {
  requireRange('clockMin', clockMin);
  requireRange('realDtS', realDtS);
  return clockMin + (realDtS * TIME_SCALE) / SECONDS_PER_MINUTE;
}

export function timeOfDay(clockMin: number): { day: number; hour: number; minute: number } {
  requireRange('clockMin', clockMin);
  const minuteOfDay = Math.floor(clockMin % MINUTES_PER_DAY);
  return {
    day: Math.floor(clockMin / MINUTES_PER_DAY),
    hour: Math.floor(minuteOfDay / MINUTES_PER_HOUR),
    minute: minuteOfDay % MINUTES_PER_HOUR,
  };
}

export function isNight(clockMin: number): boolean {
  requireRange('clockMin', clockMin);
  const minute = clockMin % MINUTES_PER_DAY;
  return minute < SIM_CONSTANTS.nightEndMin || minute >= SIM_CONSTANTS.nightStartMin;
}

export function weekday(state: Pick<SimState, 'clockMin' | 'startWeekday'>): number {
  requireRange('startWeekday', state.startWeekday, 0, DAYS_PER_WEEK - 1);
  if (!Number.isInteger(state.startWeekday)) throw new RangeError('startWeekday must be integer');
  return (state.startWeekday + timeOfDay(state.clockMin).day) % DAYS_PER_WEEK;
}

export function minutesUntil(clockMin: number, targetMinuteOfDay: number): number {
  requireRange('clockMin', clockMin);
  requireRange('targetMinuteOfDay', targetMinuteOfDay);
  if (targetMinuteOfDay >= MINUTES_PER_DAY) throw new RangeError('Target must be within a day');
  const difference =
    (targetMinuteOfDay - (clockMin % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return difference === 0 ? MINUTES_PER_DAY : difference;
}

export function fuelUsedL(input: SimInput, difficulty: DifficultyParams): number {
  validateInput(input);
  requireRange('fuelMul', difficulty.fuelMul);
  if (input.distanceM === 0) return 0;
  const speedFactor =
    1 + SPEED_PENALTY * ((input.speedKmh - ECONOMY_SPEED_KMH) / ECONOMY_SPEED_KMH) ** 2;
  const gradeFactor = clamp(1 + GRADE_FACTOR * input.grade, MIN_GRADE_FACTOR, MAX_GRADE_FACTOR);
  const loadFactor = 1 + LOAD_FACTOR_PER_KG * input.loadKg;
  return (
    (((input.distanceM / METERS_PER_KM) * SIM_CONSTANTS.baseFuelLPer100Km) / FUEL_REFERENCE_KM) *
    speedFactor *
    gradeFactor *
    loadFactor *
    difficulty.fuelMul
  );
}

export function applyFuel(
  state: SimState,
  input: SimInput,
  difficulty: DifficultyParams,
): { state: SimState; outOfFuel: boolean } {
  requireRange('fuelL', state.fuelL, 0, SIM_CONSTANTS.tankL);
  const used = fuelUsedL(input, difficulty);
  const floor = difficulty.fuelCanRunOut
    ? 0
    : Math.min(state.fuelL, SIM_CONSTANTS.relaxedFuelFloorL);
  const fuelL = clamp(state.fuelL - used, floor, SIM_CONSTANTS.tankL);
  return { state: { ...state, fuelL }, outOfFuel: state.fuelL > 0 && fuelL === 0 };
}

export function spend(state: SimState, amountVnd: number): SimResult {
  requireMoney('amountVnd', amountVnd);
  requireMoney('moneyVnd', state.moneyVnd);
  if (state.moneyVnd < amountVnd) return { ok: false, reason: 'insufficientFunds' };
  return { ok: true, state: { ...state, moneyVnd: state.moneyVnd - amountVnd } };
}

export function refuel(state: SimState, liters: number, pricePerL: number): SimResult {
  requireRange('liters', liters);
  requireRange('pricePerL', pricePerL);
  if (pricePerL === 0) throw new RangeError('pricePerL must be positive');
  requireRange('fuelL', state.fuelL, 0, SIM_CONSTANTS.tankL);
  requireMoney('moneyVnd', state.moneyVnd);
  if (state.fuelL === SIM_CONSTANTS.tankL) return { ok: false, reason: 'tankFull' };
  const bought = Math.min(liters, SIM_CONSTANTS.tankL - state.fuelL, state.moneyVnd / pricePerL);
  if (bought === 0) return { ok: false, reason: 'insufficientFunds' };
  // Round up so splitting a purchase into tiny pieces can never yield free fuel; the epsilon
  // keeps float noise (0.1 * 30000) from charging an extra đồng.
  const cost = Math.min(state.moneyVnd, Math.ceil(bought * pricePerL - 1e-9));
  return {
    ok: true,
    state: {
      ...state,
      fuelL: clamp(state.fuelL + bought, 0, SIM_CONSTANTS.tankL),
      moneyVnd: state.moneyVnd - cost,
    },
  };
}

export function callRescue(state: SimState, priceVnd: number): SimResult {
  requireRange('fuelL', state.fuelL, 0, SIM_CONSTANTS.tankL);
  const paid = spend(state, priceVnd);
  if (!paid.ok) return paid;
  return {
    ok: true,
    state: {
      ...paid.state,
      fuelL: clamp(state.fuelL + SIM_CONSTANTS.rescueFuelL, 0, SIM_CONSTANTS.tankL),
    },
  };
}
