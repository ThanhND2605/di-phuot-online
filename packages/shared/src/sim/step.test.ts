import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createInitialState, stepSim } from './step.ts';
import type { Activity, DifficultyParams, PartId, SimInput, SimState } from './types.ts';

// Fixtures transcribed from docs/sim-design.md; shared must not import content.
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
const difficulties = [relaxed, phuot, real];
const ride: SimInput = {
  // One GAME hour: 1200 real seconds * TIME_SCALE 3 / 3600.
  realDtS: 1200,
  distanceM: 40_000,
  speedKmh: 40,
  grade: 0,
  brake: 0,
  roadRoughness: 0,
  raining: false,
  hasRaincoat: false,
  activity: 'riding',
  loadKg: 0,
};
const parts: PartId[] = ['tyre', 'brake', 'chain', 'oil'];

function initial(): SimState {
  return {
    clockMin: 420,
    startWeekday: 3,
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
}

function cloneState(state: SimState): SimState {
  return { ...state, bike: { ...state.bike }, faults: [...state.faults] };
}

function freezeState(state: SimState): SimState {
  Object.freeze(state.bike);
  Object.freeze(state.faults);
  return Object.freeze(state);
}

describe('createInitialState', () => {
  it.each(difficulties)('initializes every field for $id', (difficulty) => {
    const result = createInitialState(Object.freeze(difficulty), 1, 3);
    expect(result).toEqual({ ...initial(), moneyVnd: difficulty.startMoneyVnd });
  });

  it.each([0, 1, 6])('preserves valid startWeekday %s', (weekday) => {
    expect(createInitialState(phuot, 1, weekday).startWeekday).toBe(weekday);
  });

  it.each([
    [0, 0],
    [0xffffffff, 0xffffffff],
    [-1, 0xffffffff],
    [0x100000001, 1],
  ])('normalizes seed %s to uint32 %s', (seed, expected) => {
    expect(createInitialState(phuot, seed, 0).rngSeed).toBe(expected);
  });

  it.each([-1, 7, 0.5, 6.5, NaN, Infinity, -Infinity])('rejects startWeekday %s', (weekday) => {
    expect(() => createInitialState(phuot, 1, weekday)).toThrow(RangeError);
  });

  it('returns independent states and nested containers', () => {
    const first = createInitialState(phuot, 1, 3);
    const second = createInitialState(phuot, 1, 3);
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.bike).not.toBe(second.bike);
    expect(first.faults).not.toBe(second.faults);
  });
});

describe('stepSim', () => {
  it('advances one riding hour and 40 km from initial state without mutating inputs', () => {
    const state = freezeState(initial());
    const before = cloneState(state);
    const result = stepSim(state, Object.freeze(ride), Object.freeze(phuot));
    expect(result.state).not.toBe(state);
    expect(result.state.clockMin).toBe(480);
    expect(result.state.fuelL).toBeCloseTo(2.92, 12); // 40 * 2.7 / 100 = 1.08 L.
    expect(result.state.stamina).toBe(94);
    expect(result.state.satiety).toBe(72);
    expect(result.state.hydration).toBe(68);
    expect(result.state.odometerM).toBe(40_000);
    expect(result.state.bike).toEqual({ tyre: 96, brake: 98, chain: 96.8, oil: 94 });
    // Four mulberry32 draws: .62707, .0027357, .52745, .98105.
    // The brake draw is below 1 - (1 - .00159)^40; the other draws exceed their risk.
    expect(result.state.rngSeed).toBe(3031295957);
    expect(result.state.faults).toEqual(['brakeFade']);
    expect(result.events).toEqual([{ type: 'breakdown', fault: 'brakeFade' }]);
    expect(result.state.moneyVnd).toBe(state.moneyVnd);
    expect(result.state.startWeekday).toBe(3);
    expect(state).toEqual(before);
  });

  it('uses start-of-step night, satiety and hydration even when advancing across their thresholds', () => {
    const state = freezeState({ ...initial(), clockMin: 1100, satiety: 30, hydration: 30 });
    const difficulty = { ...phuot, failuresEnabled: false };
    const first = stepSim(state, ride, difficulty);
    expect(first.state.clockMin).toBe(1160);
    expect(first.state.stamina).toBe(94);
    expect(first.state.satiety).toBe(22);
    expect(first.state.hydration).toBe(18);
    const second = stepSim(first.state, ride, difficulty);
    // Second step starts at night, hungry and thirsty: 6 * 1.25 * 1.5 * 1.5.
    expect(second.state.stamina).toBeCloseTo(77.125, 12);
  });

  it('applies wear before rolling failures', () => {
    const result = stepSim(
      initial(),
      { ...ride, distanceM: 1000 },
      { ...phuot, wearMul: 1000, failureMul: 110 },
    );
    expect(result.state.bike.tyre).toBe(0);
    // With seed 1: r=.62707. Before wear p=.165; after wear p=.66.
    expect(result.state.faults).toContain('flatTyre');
    expect(result.events).toContainEqual({ type: 'breakdown', fault: 'flatTyre' });
    expect(result.state.odometerM).toBe(1000);
  });

  it('emits outOfFuel, exhausted and new breakdowns once, in pipeline order', () => {
    const state = freezeState({ ...initial(), fuelL: 0.027, stamina: 6 });
    const difficulty = { ...phuot, failureMul: 1_000_000 };
    const input = { ...ride, distanceM: 1000 };
    const first = stepSim(state, input, difficulty);
    expect(first.state.fuelL).toBe(0);
    expect(first.state.stamina).toBe(0);
    expect(first.state.faults).toEqual(['flatTyre', 'brakeFade', 'brokenChain', 'overheat']);
    expect(first.events).toEqual([
      { type: 'outOfFuel' },
      { type: 'exhausted' },
      { type: 'breakdown', fault: 'flatTyre' },
      { type: 'breakdown', fault: 'brakeFade' },
      { type: 'breakdown', fault: 'brokenChain' },
      { type: 'breakdown', fault: 'overheat' },
    ]);
    const second = stepSim(freezeState(first.state), input, difficulty);
    expect(second.events).toEqual([]);
    expect(second.state.rngSeed).toBe(first.state.rngSeed);
    expect(second.state.faults).toEqual(first.state.faults);
    expect(state.fuelL).toBe(0.027);
    expect(state.stamina).toBe(6);
    expect(state.faults).toEqual([]);
  });

  it('does not emit resource events before reaching zero or breakdowns when disabled', () => {
    const result = stepSim(
      { ...initial(), fuelL: 0.028, stamina: 6.1 },
      { ...ride, distanceM: 1000 },
      { ...phuot, failuresEnabled: false },
    );
    expect(result.events).toEqual([]);
    expect(result.state.fuelL).toBeCloseTo(0.001, 12);
    expect(result.state.stamina).toBeCloseTo(0.1, 12);
    expect(result.state.rngSeed).toBe(1);
  });

  it('sleeps eight game hours at a homestay, restoring stamina and preserving the bike and fuel', () => {
    const state = freezeState({ ...initial(), stamina: 0 });
    const result = stepSim(
      state,
      { ...ride, realDtS: 9600, distanceM: 0, speedKmh: 0, activity: 'sleeping' },
      phuot,
    );
    expect(result.state).toEqual({
      ...state,
      clockMin: 900,
      stamina: 100,
      satiety: 48,
      hydration: 32,
    });
    expect(result.events).toEqual([]);
  });

  it('accepts a difficulty change between steps without resetting state or money', () => {
    const first = stepSim(initial(), ride, relaxed);
    expect(first.state.fuelL).toBeCloseTo(3.136, 12);
    expect(first.state.stamina).toBe(97);
    expect(first.state.bike.tyre).toBe(98);
    expect(first.events).toEqual([]);
    const second = stepSim(first.state, ride, real);
    expect(second.state.fuelL).toBeCloseTo(1.786, 12);
    expect(second.state.stamina).toBeCloseTo(89.2, 12);
    expect(second.state.bike.tyre).toBe(92);
    expect(second.state.clockMin).toBe(540);
    expect(second.state.odometerM).toBe(80_000);
    expect(second.state.moneyVnd).toBe(2_000_000);
  });

  it('returns a new state but no changes or events for a zero-duration zero-distance step', () => {
    const state = freezeState(initial());
    const result = stepSim(state, { ...ride, realDtS: 0, distanceM: 0 }, phuot);
    expect(result.state).not.toBe(state);
    expect(result).toEqual({ state, events: [] });
  });
});

const inputNumbers = [
  'realDtS',
  'distanceM',
  'speedKmh',
  'grade',
  'brake',
  'roadRoughness',
  'loadKg',
] as const;
const stateNumbers = [
  'clockMin',
  'startWeekday',
  'fuelL',
  'stamina',
  'satiety',
  'hydration',
  'moneyVnd',
  'rngSeed',
  'odometerM',
] as const;
const difficultyNumbers = [
  'fuelMul',
  'staminaMul',
  'hungerMul',
  'wearMul',
  'failureMul',
  'startMoneyVnd',
] as const;
const nonfinite = [NaN, Infinity, -Infinity];

describe('stepSim validation', () => {
  it.each(inputNumbers.flatMap((field) => nonfinite.map((value) => ({ field, value }))))(
    'rejects nonfinite input.$field=$value',
    ({ field, value }) => {
      expect(() => stepSim(initial(), { ...ride, [field]: value }, phuot)).toThrow(RangeError);
    },
  );

  it.each(stateNumbers.flatMap((field) => nonfinite.map((value) => ({ field, value }))))(
    'rejects nonfinite state.$field=$value',
    ({ field, value }) => {
      expect(() => stepSim({ ...initial(), [field]: value }, ride, phuot)).toThrow(RangeError);
    },
  );

  it.each(parts.flatMap((part) => nonfinite.map((value) => ({ part, value }))))(
    'rejects nonfinite bike.$part=$value',
    ({ part, value }) => {
      const state = initial();
      state.bike[part] = value;
      expect(() => stepSim(state, ride, phuot)).toThrow(RangeError);
    },
  );

  it.each(difficultyNumbers.flatMap((field) => nonfinite.map((value) => ({ field, value }))))(
    'rejects nonfinite difficulty.$field=$value',
    ({ field, value }) => {
      expect(() => stepSim(initial(), ride, { ...phuot, [field]: value })).toThrow(RangeError);
    },
  );

  it.each(['realDtS', 'distanceM', 'speedKmh', 'loadKg'] as const)(
    'rejects negative %s',
    (field) => {
      expect(() => stepSim(initial(), { ...ride, [field]: -0.001 }, phuot)).toThrow(RangeError);
    },
  );

  it.each(['brake', 'roadRoughness'] as const)('rejects %s outside [0,1]', (field) => {
    expect(() => stepSim(initial(), { ...ride, [field]: -0.001 }, phuot)).toThrow(RangeError);
    expect(() => stepSim(initial(), { ...ride, [field]: 1.001 }, phuot)).toThrow(RangeError);
  });

  it.each(['idle', 'resting', 'sleeping'] as const)(
    'rejects positive distance while %s',
    (activity) => {
      expect(() => stepSim(initial(), { ...ride, activity }, phuot)).toThrow(RangeError);
    },
  );

  it.each([0, 1])('accepts brake and roughness boundary %s', (value) => {
    const result = stepSim(initial(), { ...ride, brake: value, roadRoughness: value }, relaxed);
    expect(result.state.clockMin).toBe(480);
  });
});

const validStep = fc
  .record({
    realDtS: fc.integer({ min: 0, max: 20_000 }),
    distanceM: fc.integer({ min: 0, max: 200_000 }),
    speedKmh: fc.integer({ min: 0, max: 150 }),
    grade: fc.integer({ min: -30, max: 30 }).map((value) => value / 100),
    brake: fc.integer({ min: 0, max: 100 }).map((value) => value / 100),
    roadRoughness: fc.integer({ min: 0, max: 100 }).map((value) => value / 100),
    raining: fc.boolean(),
    hasRaincoat: fc.boolean(),
    activity: fc.constantFrom<Activity>('riding', 'idle', 'resting', 'sleeping'),
    loadKg: fc.integer({ min: 0, max: 100 }),
  })
  .map((input): SimInput => ({
    ...input,
    distanceM: input.activity === 'riding' ? input.distanceM : 0,
  }));

describe('stepSim properties over valid step sequences', () => {
  it.each(difficulties)('preserves bounds, monotonicity and determinism for $id', (difficulty) => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.array(validStep, { minLength: 1, maxLength: 40 }),
        (seed, inputs) => {
          let state = { ...initial(), rngSeed: seed, moneyVnd: difficulty.startMoneyVnd };
          for (const input of inputs) {
            const before = cloneState(state);
            const result = stepSim(
              freezeState(state),
              Object.freeze(input),
              Object.freeze(difficulty),
            );
            expect(result).toEqual(stepSim(cloneState(before), { ...input }, { ...difficulty }));
            expect(state).toEqual(before);
            expect(result.state).not.toBe(state);
            expect(result.state.fuelL).toBeGreaterThanOrEqual(0);
            expect(result.state.fuelL).toBeLessThanOrEqual(4);
            expect(result.state.fuelL).toBeLessThanOrEqual(state.fuelL);
            expect(result.state.moneyVnd).toBeGreaterThanOrEqual(0);
            expect(Number.isInteger(result.state.moneyVnd)).toBe(true);
            for (const value of [
              result.state.stamina,
              result.state.satiety,
              result.state.hydration,
              ...parts.map((part) => result.state.bike[part]),
            ]) {
              expect(value).toBeGreaterThanOrEqual(0);
              expect(value).toBeLessThanOrEqual(100);
            }
            expect(result.state.clockMin).toBeGreaterThanOrEqual(state.clockMin);
            expect(result.state.odometerM).toBeGreaterThanOrEqual(state.odometerM);
            expect(result.state.clockMin).toBeCloseTo(state.clockMin + input.realDtS / 20, 8);
            expect(result.state.odometerM).toBe(state.odometerM + input.distanceM);
            expect(result.state.rngSeed).toBe(result.state.rngSeed >>> 0);
            expect(new Set(result.state.faults).size).toBe(result.state.faults.length);
            if (difficulty.id === 'relaxed') {
              expect(result.state.fuelL).toBeGreaterThan(0);
              expect(result.state.faults).toEqual([]);
              expect(
                result.events.filter(
                  (event) => event.type === 'outOfFuel' || event.type === 'breakdown',
                ),
              ).toEqual([]);
              expect(result.state.rngSeed).toBe(seed);
            }
            state = result.state;
          }
        },
      ),
      { numRuns: 75 },
    );
  });
});
