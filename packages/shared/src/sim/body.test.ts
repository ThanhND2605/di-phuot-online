import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { applyBody, eat, rideLimits } from './body.ts';
import type { FaultId } from './types.ts';
import type { DifficultyParams, SimInput, SimState } from './types.ts';

const phuot: DifficultyParams = {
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
const relaxed: DifficultyParams = {
  id: 'relaxed',
  fuelMul: 0.8,
  staminaMul: 0.5,
  hungerMul: 0.6,
  wearMul: 0.5,
  failureMul: 0,
  fuelCanRunOut: false,
  failuresEnabled: false,
  fastTravel: true,
  startMoneyVnd: 3_000_000,
};
const real: DifficultyParams = {
  id: 'real',
  fuelMul: 1.25,
  staminaMul: 1.3,
  hungerMul: 1.2,
  wearMul: 1.5,
  failureMul: 2,
  fuelCanRunOut: true,
  failuresEnabled: true,
  fastTravel: false,
  startMoneyVnd: 1_500_000,
};
function state(patch: Partial<SimState> = {}): SimState {
  return {
    clockMin: 600,
    startWeekday: 6,
    fuelL: 4,
    stamina: 80,
    satiety: 80,
    hydration: 80,
    bike: { tyre: 100, brake: 100, chain: 100, oil: 100 },
    faults: [],
    moneyVnd: 200_000,
    rngSeed: 42,
    odometerM: 0,
    ...patch,
  };
}
function input(patch: Partial<SimInput> = {}): SimInput {
  return {
    realDtS: 1200,
    distanceM: 150_000,
    speedKmh: 40,
    grade: 0,
    brake: 0,
    roadRoughness: 0,
    raining: false,
    hasRaincoat: false,
    activity: 'riding',
    loadKg: 0,
    ...patch,
  };
}
function freezeState(value: SimState): SimState {
  Object.freeze(value.bike);
  Object.freeze(value.faults);
  return Object.freeze(value);
}
const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

describe('body', () => {
  it.each([
    ['day riding', {}, {}, phuot, 74, 72, 68],
    ['rain without coat', {}, { raining: true }, phuot, 71, 72, 68],
    ['rain with coat', {}, { raining: true, hasRaincoat: true }, phuot, 74, 72, 68],
    ['night', { clockMin: 1200 }, {}, phuot, 72.5, 72, 68],
    ['hungry', { satiety: 20 }, {}, phuot, 71, 12, 68],
    ['thirsty', { hydration: 20 }, {}, phuot, 71, 72, 8],
    ['rough road', {}, { roadRoughness: 1 }, phuot, 68, 72, 68],
    ['relaxed', {}, {}, relaxed, 77, 75.2, 72.8],
    ['idle', {}, { activity: 'idle', distanceM: 0 }, phuot, 79, 72, 68],
    [
      'resting ignores multipliers',
      { clockMin: 1200, satiety: 20, hydration: 20 },
      { activity: 'resting', distanceM: 0, raining: true, roadRoughness: 1 },
      real,
      95,
      10.4,
      5.6,
    ],
    [
      'eight hours sleeping',
      { stamina: 0 },
      { activity: 'sleeping', distanceM: 0, realDtS: 9600 },
      phuot,
      100,
      48,
      32,
    ],
    [
      'all depletion multipliers multiply',
      { clockMin: 1200, satiety: 20, hydration: 20 },
      { raining: true, roadRoughness: 1 },
      phuot,
      29.375,
      12,
      8,
    ],
    [
      'threshold thirty is not hungry or thirsty',
      { satiety: 30, hydration: 30 },
      {},
      phuot,
      74,
      22,
      18,
    ],
    ['clamp to zero', { stamina: 1, satiety: 1, hydration: 1 }, {}, phuot, 0, 0, 0],
    [
      'clamp recovery to hundred',
      { stamina: 99 },
      { activity: 'resting', distanceM: 0 },
      phuot,
      100,
      72,
      68,
    ],
  ] satisfies [
    string,
    Partial<SimState>,
    Partial<SimInput>,
    DifficultyParams,
    number,
    number,
    number,
  ][])('%s', (_name, statePatch, inputPatch, difficulty, stamina, satiety, hydration) => {
    const before = freezeState(state(statePatch));
    const snapshot = { ...before, bike: { ...before.bike }, faults: [...before.faults] };
    const result = applyBody(before, input(inputPatch), difficulty);
    expect(result.state.stamina).toBeCloseTo(stamina, 10);
    expect(result.state.satiety).toBeCloseTo(satiety, 10);
    expect(result.state.hydration).toBeCloseTo(hydration, 10);
    expect(result.state).toEqual({
      ...before,
      stamina: result.state.stamina,
      satiety: result.state.satiety,
      hydration: result.state.hydration,
    });
    expect(before).toEqual(snapshot);
  });
  it('emits exhaustion once when crossing zero', () => {
    const first = applyBody(state({ stamina: 1 }), input(), phuot);
    expect(first.exhausted).toBe(true);
    expect(first.state.stamina).toBe(0);
    expect(applyBody(first.state, input(), phuot).exhausted).toBe(false);
  });
  it('does not emit exhaustion for a positive remainder', () =>
    expect(applyBody(state(), input(), phuot).exhausted).toBe(false));
  it('keeps all body meters in range', () => {
    fc.assert(
      fc.property(
        finite(0, 100),
        finite(0, 100),
        finite(0, 100),
        finite(0, 100_000),
        fc.constantFrom('riding', 'idle', 'resting', 'sleeping'),
        fc.constantFrom(phuot, relaxed, real),
        (stamina, satiety, hydration, realDtS, activity, difficulty) => {
          const after = applyBody(
            state({ stamina, satiety, hydration }),
            input({ realDtS, activity, distanceM: activity === 'riding' ? 100 : 0 }),
            difficulty,
          ).state;
          for (const meter of [after.stamina, after.satiety, after.hydration]) {
            expect(meter).toBeGreaterThanOrEqual(0);
            expect(meter).toBeLessThanOrEqual(100);
          }
        },
      ),
    );
  });
  // Short steps keep comparisons strict before the lower clamp can erase differences.
  it('riding drains more stamina than idle', () => {
    fc.assert(
      fc.property(finite(1, 1200), (realDtS) => {
        expect(applyBody(state(), input({ realDtS }), phuot).state.stamina).toBeLessThan(
          applyBody(state(), input({ realDtS, distanceM: 0, activity: 'idle' }), phuot).state
            .stamina,
        );
      }),
    );
  });
  it('real drains more than phuot, which drains more than relaxed', () => {
    fc.assert(
      fc.property(finite(1, 1200), (realDtS) => {
        const values = [real, phuot, relaxed].map(
          (difficulty) => applyBody(state(), input({ realDtS }), difficulty).state.stamina,
        );
        const [a, b, c] = values;
        if (a === undefined || b === undefined || c === undefined)
          throw new Error('Missing difficulty result');
        expect(a).toBeLessThan(b);
        expect(b).toBeLessThan(c);
      }),
    );
  });
});
describe('eat', () => {
  it.each([
    [false, 30, 40, 50],
    [true, 35, 50, 65],
  ])('adds food with specialty=%s', (specialty, stamina, satiety, hydration) => {
    const before = freezeState(state({ stamina: 20, satiety: 20, hydration: 20 }));
    expect(eat(before, { stamina: 10, satiety: 20, hydration: 30, specialty })).toEqual({
      ...before,
      stamina,
      satiety,
      hydration,
    });
    expect(before).toEqual(state({ stamina: 20, satiety: 20, hydration: 20 }));
  });
  it('caps every meter at hundred', () =>
    expect(eat(state(), { stamina: 100, satiety: 100, hydration: 100, specialty: true })).toEqual({
      ...state(),
      stamina: 100,
      satiety: 100,
      hydration: 100,
    }));
});
describe('ride limits', () => {
  it('healthy rider has unrestricted limits', () =>
    expect(rideLimits(state())).toEqual({
      maxSpeedKmh: Infinity,
      brakeMul: 1,
      steerShake: 0,
      visionBlur: 0,
    }));
  it.each([
    [0, [], 4],
    [4, ['brokenChain'], 4],
    [4, ['flatTyre'], 10],
    [4, ['overheat'], 25],
    [4, ['overheat', 'flatTyre', 'brokenChain'], 4],
    [0, ['overheat', 'flatTyre'], 4],
  ] satisfies [number, FaultId[], number][])(
    'takes the lowest speed limit',
    (fuelL, faults, maxSpeedKmh) => {
      expect(rideLimits(state({ fuelL, faults }))).toEqual({
        maxSpeedKmh,
        brakeMul: 1,
        steerShake: 0,
        visionBlur: 0,
      });
    },
  );
  it('brake fade halves braking', () =>
    expect(rideLimits(state({ faults: ['brakeFade'] }))).toEqual({
      maxSpeedKmh: Infinity,
      brakeMul: 0.5,
      steerShake: 0,
      visionBlur: 0,
    }));
  it.each([
    [15, 0.5, 0.25],
    [30, 0, 0],
  ])('fatigue limits at stamina %s', (stamina, steerShake, visionBlur) => {
    expect(rideLimits(state({ stamina }))).toEqual({
      maxSpeedKmh: Infinity,
      brakeMul: 1,
      steerShake,
      visionBlur,
    });
  });
});
