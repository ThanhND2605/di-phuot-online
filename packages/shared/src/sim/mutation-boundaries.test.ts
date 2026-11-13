import { describe, expect, it } from 'vitest';
import { failureProbability, nextRandom, rollFailures } from './bike.ts';
import { applyBody } from './body.ts';
import {
  advanceClock,
  fuelUsedL,
  isNight,
  minutesUntil,
  refuel,
  timeOfDay,
  weekday,
} from './resources.ts';
import { createInitialState, stepSim } from './step.ts';
import { parseDifficultyParams } from './types.ts';
import { requireMoney, requireRange, validateInput } from './validate.ts';
import type { DifficultyParams, SimInput, SimState } from './types.ts';

const difficulty: DifficultyParams = {
  id: 'phuot',
  fuelMul: 1,
  staminaMul: 1,
  hungerMul: 1,
  wearMul: 1,
  failureMul: 1,
  fuelCanRunOut: true,
  failuresEnabled: true,
  fastTravel: true,
  startMoneyVnd: 2_000_000,
};
const input: SimInput = {
  realDtS: 20,
  distanceM: 1000,
  speedKmh: 40,
  grade: 0,
  brake: 0,
  roadRoughness: 0,
  raining: false,
  hasRaincoat: false,
  activity: 'riding',
  loadKg: 0,
};
const state: SimState = {
  clockMin: 420,
  startWeekday: 2,
  fuelL: 4,
  stamina: 100,
  satiety: 80,
  hydration: 80,
  bike: { tyre: 100, brake: 100, chain: 100, oil: 100 },
  faults: [],
  moneyVnd: 2_000_000,
  rngSeed: 1,
  odometerM: 0,
};

describe('simulation mutation boundary behavior', () => {
  it('accepts both uint32 seed endpoints and rejects values outside or fractional', () => {
    expect(nextRandom(0).seed).toBe(0x6d2b79f5);
    expect(nextRandom(0xffff_ffff).seed).toBe(0x6d2b79f4);
    for (const seed of [-1, 0x1_0000_0000, 1.5]) {
      expect(() => nextRandom(seed)).toThrow(RangeError);
      expect(() => nextRandom(seed)).toThrow(/seed/);
    }
  });

  it('keeps zero-distance failure risk exactly zero and positive distance nonzero', () => {
    expect(failureProbability('tyre', 100, 0, 0, 0, difficulty)).toBe(0);
    expect(failureProbability('tyre', 100, 1, 0, 0, difficulty)).toBeCloseTo(0.0015, 14);
  });

  it('does not trigger a breakdown when the RNG draw equals the computed probability', () => {
    const draw = nextRandom(state.rngSeed).value;
    const exactThresholdDifficulty = { ...difficulty, failureMul: draw / 0.0015 };
    const probability = failureProbability('tyre', 100, 1, 0, 0, exactThresholdDifficulty);
    expect(probability).toBe(draw);
    expect(
      rollFailures(
        { ...state, faults: ['brakeFade', 'brokenChain', 'overheat'] },
        input,
        exactThresholdDifficulty,
      ).newFaults,
    ).toEqual([]);
  });

  it('applies the one-hour riding stamina rate at the neutral boundary conditions', () => {
    const result = applyBody(state, { ...input, realDtS: 1200 }, difficulty);
    expect(result.state.stamina).toBe(94);
    expect(result.state.satiety).toBe(72);
    expect(result.state.hydration).toBe(68);
    expect(result.exhausted).toBe(false);
  });

  it('handles day rollover and night boundaries at 23:59, midnight and threshold minutes', () => {
    expect(timeOfDay(1439)).toEqual({ day: 0, hour: 23, minute: 59 });
    expect(timeOfDay(1440)).toEqual({ day: 1, hour: 0, minute: 0 });
    expect(timeOfDay(2880)).toEqual({ day: 2, hour: 0, minute: 0 });
    expect(isNight(329)).toBe(true);
    expect(isNight(330)).toBe(false);
    expect(isNight(1109)).toBe(false);
    expect(isNight(1110)).toBe(true);
    expect(isNight(2550)).toBe(true);
    expect(isNight(2550 + 1440)).toBe(true);
  });

  it('returns a full day for the current target and wraps exact minute targets', () => {
    expect(minutesUntil(1439, 0)).toBe(1);
    expect(minutesUntil(1440, 0)).toBe(1440);
    expect(minutesUntil(1439, 1439)).toBe(1440);
    expect(() => minutesUntil(0, 1440)).toThrow(RangeError);
    expect(() => minutesUntil(0, 1440)).toThrow(/Target must be within a day/);
    expect(advanceClock(1439, 20)).toBe(1440);
    expect(() => weekday({ clockMin: 0, startWeekday: 2.5 })).toThrow(RangeError);
    expect(() => weekday({ clockMin: 0, startWeekday: 2.5 })).toThrow(
      /startWeekday must be integer/,
    );
    expect(weekday({ clockMin: 7 * 1440, startWeekday: 0 })).toBe(0);
    expect(weekday({ clockMin: 9 * 1440, startWeekday: 5 })).toBe(0);
  });

  it('reports exactly zero fuel use for zero distance regardless of other valid factors', () => {
    expect(
      fuelUsedL({ ...input, distanceM: 0, speedKmh: 150, grade: 0.5, loadKg: 100 }, difficulty),
    ).toBe(0);
  });

  it('rejects a zero refuel price with its named positive-price constraint', () => {
    expect(() => refuel(state, 1, 0)).toThrow(RangeError);
    expect(() => refuel(state, 1, 0)).toThrow(/pricePerL must be positive/);
  });

  it('validates range and integer money with useful RangeError messages', () => {
    expect(() => requireRange('brake', 1.01, 0, 1)).toThrow(RangeError);
    expect(() => requireRange('brake', 1.01, 0, 1)).toThrow(/brake/);
    expect(() => requireMoney('amountVnd', 1.5)).toThrow(RangeError);
    expect(() => requireMoney('amountVnd', 1.5)).toThrow(/amountVnd must be an integer/);
    expect(() => validateInput({ ...input, activity: 'idle', distanceM: 1 })).toThrow(RangeError);
    expect(() => validateInput({ ...input, activity: 'idle', distanceM: 1 })).toThrow(
      /Only riding can cover distance/,
    );
  });

  it.each([
    ['realDtS', { realDtS: -1 }, /realDtS/],
    ['distanceM', { distanceM: -1 }, /distanceM/],
    ['speedKmh', { speedKmh: -1 }, /speedKmh/],
    ['loadKg', { loadKg: -1 }, /loadKg/],
    ['grade', { grade: Number.NaN }, /grade/],
    ['brake', { brake: 1.01 }, /brake/],
    ['roadRoughness', { roadRoughness: 1.01 }, /roadRoughness/],
  ] as const)('names invalid %s in its RangeError', (_field, patch, message) => {
    expect(() => validateInput({ ...input, ...patch })).toThrow(RangeError);
    expect(() => validateInput({ ...input, ...patch })).toThrow(message);
  });

  it('validates difficult parse errors and preserves field paths in combined diagnostics', () => {
    expect(() => parseDifficultyParams({ ...difficulty, fuelMul: -1, startMoneyVnd: 1.5 })).toThrow(
      /fuelMul:.*startMoneyVnd:/,
    );
    expect(() => parseDifficultyParams({ ...difficulty, id: 'extreme' })).toThrow(
      /id: Invalid option/,
    );
    expect(() => parseDifficultyParams({ ...difficulty, id: '' })).toThrow(/id: Invalid option/);
    expect(() =>
      parseDifficultyParams({ ...difficulty, id: 'relaxed', fuelMul: -1, startMoneyVnd: 1.5 }),
    ).toThrow(/; /);
  });

  it('checks step state seed and weekday errors by type and field name', () => {
    expect(() => stepSim({ ...state, startWeekday: 2.5 }, input, difficulty)).toThrow(RangeError);
    expect(() => stepSim({ ...state, startWeekday: 2.5 }, input, difficulty)).toThrow(
      /startWeekday/,
    );
    expect(() => stepSim({ ...state, rngSeed: 1.5 }, input, difficulty)).toThrow(RangeError);
    expect(() => stepSim({ ...state, rngSeed: 1.5 }, input, difficulty)).toThrow(/rngSeed/);
    expect(createInitialState(difficulty, -1, 0).rngSeed).toBe(0xffff_ffff);
    expect(() => stepSim({ ...state, moneyVnd: 1.5 }, input, difficulty)).toThrow(RangeError);
    expect(() => stepSim({ ...state, moneyVnd: 1.5 }, input, difficulty)).toThrow(/moneyVnd/);
    expect(() => stepSim({ ...state, rngSeed: 0x1_0000_0000 }, input, difficulty)).toThrow(
      /rngSeed/,
    );
    expect(() => stepSim({ ...state, odometerM: -1 }, input, difficulty)).toThrow(RangeError);
    expect(() => stepSim({ ...state, odometerM: -1 }, input, difficulty)).toThrow(/odometerM/);
    expect(() => createInitialState({ ...difficulty, startMoneyVnd: -1 }, 1, 0)).toThrow(
      RangeError,
    );
    expect(() => createInitialState({ ...difficulty, startMoneyVnd: -1 }, 1, 0)).toThrow(
      /startMoneyVnd/,
    );
  });
});
