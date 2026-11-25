import { describe, expect, it } from 'vitest';
import {
  advanceClock,
  applyBody,
  applyFuel,
  applyWear,
  callRescue,
  createInitialState,
  eat,
  failureProbability,
  fuelUsedL,
  refuel,
  isNight,
  minutesUntil,
  nextRandom,
  rideLimits,
  rollFailures,
  repairAtShop,
  repairWithKit,
  spend,
  stepSim,
  timeOfDay,
  weekday,
} from '../index.ts';
import type { DifficultyParams, SimInput, SimState } from '../index.ts';

const difficulty: DifficultyParams = {
  id: 'phuot',
  fuelMul: 1,
  staminaMul: 1,
  hungerMul: 1,
  wearMul: 1,
  failureMul: 1,
  fuelCanRunOut: true,
  failuresEnabled: false,
  fastTravel: true,
  startMoneyVnd: 200_000,
};
const state: SimState = {
  clockMin: 600,
  startWeekday: 2,
  fuelL: 3,
  stamina: 80,
  satiety: 80,
  hydration: 80,
  bike: { tyre: 100, brake: 100, chain: 100, oil: 100 },
  faults: [],
  moneyVnd: 200_000,
  rngSeed: 1,
  odometerM: 0,
};
const ride: SimInput = {
  realDtS: 1200,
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

describe('sim mutation survivors', () => {
  it('validates every difficulty multiplier by its own field name', () => {
    for (const field of ['fuelMul', 'staminaMul', 'hungerMul', 'wearMul', 'failureMul'] as const) {
      expect(() => stepSim(state, ride, { ...difficulty, [field]: -1 })).toThrow(RangeError);
      expect(() => stepSim(state, ride, { ...difficulty, [field]: -1 })).toThrow(new RegExp(field));
    }
  });

  it('reports malformed initial weekday with the public field name', () => {
    expect(() => createInitialState(difficulty, 1, 1.5)).toThrow(RangeError);
    expect(() => createInitialState(difficulty, 1, 1.5)).toThrow(/startWeekday/);
    expect(() => createInitialState(difficulty, 1, -1)).toThrow(RangeError);
    expect(() => createInitialState(difficulty, 1, -1)).toThrow(/startWeekday/);
  });

  it('validates clock and refuel inputs before computing results', () => {
    expect(() => advanceClock(600, -1)).toThrow(RangeError);
    expect(() => advanceClock(600, -1)).toThrow(/realDtS/);
    expect(() => advanceClock(-1, 20)).toThrow(RangeError);
    expect(() => advanceClock(-1, 20)).toThrow(/clockMin/);
    expect(() => refuel(state, -1, 25_000)).toThrow(RangeError);
    expect(() => refuel(state, -1, 25_000)).toThrow(/liters/);
    expect(() => refuel(state, 1, -1)).toThrow(RangeError);
    expect(() => refuel(state, 1, -1)).toThrow(/pricePerL/);
  });

  it('computes the combined speed, grade and load fuel multiplier numerically', () => {
    // 2 km at 60 km/h, +5% grade, 20 kg: 0.054 L × 1.125 × 1.4 × 1.1.
    expect(
      fuelUsedL({ ...ride, distanceM: 2000, speedKmh: 60, grade: 0.05, loadKg: 20 }, difficulty),
    ).toBeCloseTo(0.093555, 12);
  });

  it('applies body recovery only to stamina while food and water still deplete', () => {
    const result = applyBody(state, { ...ride, activity: 'resting', distanceM: 0 }, difficulty);
    expect(result.state.stamina).toBe(95);
    expect(result.state.satiety).toBe(72);
    expect(result.state.hydration).toBe(68);
  });

  it('uses the numeric per-part wear rates on a one kilometer ride', () => {
    const result = applyWear(state, ride, difficulty);
    expect(result.bike.tyre).toBeCloseTo(99.9, 12);
    expect(result.bike.brake).toBeCloseTo(99.95, 12);
    expect(result.bike.chain).toBeCloseTo(99.92, 12);
    expect(result.bike.oil).toBeCloseTo(99.85, 12);
  });

  it('keeps downhill braking wear exclusive to the brake part', () => {
    const result = applyWear(state, { ...ride, brake: 1, grade: -0.1 }, difficulty);
    expect(result.bike.tyre).toBeCloseTo(99.9, 12);
    expect(result.bike.chain).toBeCloseTo(99.92, 12);
    expect(result.bike.oil).toBeCloseTo(99.85, 12);
    expect(result.bike.brake).toBeCloseTo(97.95, 12);
  });

  it('preserves named validation errors across public sim operations', () => {
    expect(() => timeOfDay(-1)).toThrow(/clockMin/);
    expect(() => isNight(-1)).toThrow(/clockMin/);
    expect(() => weekday({ clockMin: 0, startWeekday: -1 })).toThrow(/startWeekday/);
    expect(() => minutesUntil(0, -1)).toThrow(/targetMinuteOfDay/);
    expect(() => minutesUntil(-1, 0)).toThrow(/clockMin/);
    expect(() => fuelUsedL({ ...ride, speedKmh: -1 }, difficulty)).toThrow(/speedKmh/);
    expect(() => fuelUsedL(ride, { ...difficulty, fuelMul: -1 })).toThrow(/fuelMul/);
    expect(() => applyFuel({ ...state, fuelL: -1 }, ride, difficulty)).toThrow(/fuelL/);
    expect(() => spend({ ...state, moneyVnd: -1 }, 1)).toThrow(/moneyVnd/);
    expect(() => refuel({ ...state, fuelL: -1 }, 1, 25_000)).toThrow(/fuelL/);
    expect(() => refuel({ ...state, moneyVnd: -1 }, 1, 25_000)).toThrow(/moneyVnd/);
    expect(() => callRescue({ ...state, fuelL: -1 }, 1)).toThrow(/fuelL/);
    expect(() => createInitialState(difficulty, -Infinity, 0)).toThrow(/seed/);
    expect(() => nextRandom(-1)).toThrow(/seed/);
    expect(() => repairAtShop(state, 'flatTyre', 1.5)).toThrow(/priceVnd/);
    expect(() =>
      repairWithKit(
        { ...state, faults: ['flatTyre'], bike: { ...state.bike, tyre: 101 } },
        'flatTyre',
      ),
    ).toThrow(/tyre/);
  });

  it('validates bike failure inputs and difficulty by name', () => {
    expect(() => failureProbability('tyre', 101, 1, 0, 0, difficulty)).toThrow(/condition/);
    expect(() => failureProbability('tyre', 100, -1, 0, 0, difficulty)).toThrow(/distanceKm/);
    expect(() => failureProbability('tyre', 100, 1, 2, 0, difficulty)).toThrow(/brake/);
    expect(() =>
      failureProbability('tyre', 100, 1, 0, 0, { ...difficulty, failureMul: -1 }),
    ).toThrow(/failureMul/);
    expect(() => applyWear(state, ride, { ...difficulty, wearMul: -1 })).toThrow(/wearMul/);
    expect(() =>
      applyWear({ ...state, bike: { ...state.bike, oil: 101 } }, ride, difficulty),
    ).toThrow(/oil/);
    expect(() => rollFailures(state, { ...ride, brake: 2 }, difficulty)).toThrow(/brake/);
    expect(() => failureProbability('tyre', 100, 1, 0, Number.NaN, difficulty)).toThrow(RangeError);
    expect(() => failureProbability('tyre', 100, 1, 0, Number.NaN, difficulty)).toThrow(/grade/);
    expect(() => applyWear(state, { ...ride, activity: 'idle' }, difficulty)).toThrow(RangeError);
    expect(() => applyWear(state, { ...ride, activity: 'idle' }, difficulty)).toThrow(
      /Only riding can cover distance/,
    );
  });

  it('validates body meters, food, and ride limits with their field names', () => {
    expect(() => applyBody({ ...state, stamina: 101 }, ride, difficulty)).toThrow(/stamina/);
    expect(() => applyBody(state, ride, { ...difficulty, staminaMul: -1 })).toThrow(/staminaMul/);
    expect(() => applyBody(state, ride, { ...difficulty, hungerMul: -1 })).toThrow(/hungerMul/);
    expect(() => applyBody(state, { ...ride, activity: 'idle' }, difficulty)).toThrow(RangeError);
    expect(() => applyBody(state, { ...ride, activity: 'idle' }, difficulty)).toThrow(
      /Only riding can cover distance/,
    );
    expect(() => eat(state, { stamina: -1, satiety: 1, hydration: 1, specialty: false })).toThrow(
      /stamina/,
    );
    expect(() =>
      eat({ ...state, hydration: 101 }, { stamina: 1, satiety: 1, hydration: 1, specialty: false }),
    ).toThrow(/hydration/);
    expect(() => rideLimits({ ...state, stamina: 101 })).toThrow(/stamina/);
    expect(() => rideLimits({ ...state, fuelL: 5 })).toThrow(/fuelL/);
  });
});
