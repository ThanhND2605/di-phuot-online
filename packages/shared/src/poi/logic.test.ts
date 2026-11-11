import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { eat } from '../sim/body.ts';
import { fuelUsedL, minutesUntil, spend } from '../sim/resources.ts';
import { createInitialState, stepSim } from '../sim/step.ts';
import { SIM_CONSTANTS, TIME_SCALE } from '../sim/types.ts';
import type { DifficultyParams, SimInput, SimState } from '../sim/types.ts';
import {
  buyMeal,
  fastTravel,
  nearestPoi,
  nextStop,
  restBreak,
  stayOvernight,
  stopAt,
} from './logic.ts';
import type { MealItem } from './logic.ts';

// Transcribed from docs/sim-design.md; shared never depends on content.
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
const safePhuot = Object.freeze({ ...phuot, failureMul: 0 });
const flat = Object.freeze([
  Object.freeze({ distM: 0, elevM: 100 }),
  Object.freeze({ distM: 20_000, elevM: 100 }),
]);

function initial(overrides: Partial<SimState> = {}): SimState {
  return { ...createInitialState(phuot, 1, 3), ...overrides };
}

function frozen(state: SimState): SimState {
  Object.freeze(state.bike);
  Object.freeze(state.faults);
  return Object.freeze(state);
}

function ride(distanceM: number, speedKmh = 40, grade = 0, loadKg = 0): SimInput {
  return {
    realDtS: distanceM / (speedKmh / 3.6) / TIME_SCALE,
    distanceM,
    speedKmh,
    grade,
    loadKg,
    brake: 0,
    roadRoughness: 0,
    raining: false,
    hasRaincoat: false,
    activity: 'riding',
  };
}

const meal: MealItem = Object.freeze({
  priceVnd: 50_000,
  satiety: 35,
  hydration: 10,
  stamina: 5,
  specialty: false,
});

describe('nearestPoi', () => {
  it.each([-80, 80])('includes the default boundary at delta %s m', (delta) => {
    const poi = { distM: 1000 + delta, offsetM: 300, name: 'boundary' };
    const result = nearestPoi([poi], 1000);
    if (result === undefined) throw new Error('Expected boundary POI');
    expect(result).toBe(poi);
    expect(result.name).toBe('boundary');
  });

  it.each([-80.01, 80.01])('excludes delta %s m', (delta) => {
    expect(nearestPoi([{ distM: 1000 + delta, offsetM: 0 }], 1000)).toBeUndefined();
  });

  it('selects the smallest along-route delta before considering offset', () => {
    const closest = { distM: 1010, offsetM: 300 };
    expect(nearestPoi([{ distM: 950, offsetM: 0 }, closest], 1000)).toBe(closest);
  });

  it('breaks equal along-route deltas by the smaller offset', () => {
    const closest = { distM: 1050, offsetM: 5 };
    expect(nearestPoi([{ distM: 950, offsetM: 30 }, closest], 1000)).toBe(closest);
  });

  it('returns undefined for an empty list', () => {
    expect(nearestPoi([], 1000)).toBeUndefined();
  });

  it('honors a custom along-route radius without mutating the list', () => {
    const poi = Object.freeze({ distM: 1100, offsetM: 10 });
    const pois = Object.freeze([poi]);
    expect(nearestPoi(pois, 1000, 100)).toBe(poi);
    expect(nearestPoi(pois, 1000, 99)).toBeUndefined();
    expect(pois).toEqual([{ distM: 1100, offsetM: 10 }]);
  });
});

describe('stopAt and nextStop', () => {
  const stops = Object.freeze([
    Object.freeze({ distM: 1000, name: 'first' }),
    Object.freeze({ distM: 1400, name: 'second' }),
    Object.freeze({ distM: 2000, name: 'last' }),
  ] as const);

  it.each([800, 1200])('stopAt includes a stop exactly 200 m away at %s', (position) => {
    expect(stopAt([stops[0]], position)).toBe(stops[0]);
  });

  it.each([799.99, 2200.01])('stopAt excludes stops outside 200 m at %s', (position) => {
    expect(stopAt(stops, position)).toBeUndefined();
  });

  it('stopAt chooses the nearest stop in range', () => {
    const result = stopAt(stops, 1350);
    if (result === undefined) throw new Error('Expected second stop');
    expect(result.name).toBe('second');
    expect(result).toBe(stops[1]);
  });

  it('stopAt honors a custom radius', () => {
    expect(stopAt(stops, 1300, 100)).toBe(stops[1]);
    expect(stopAt(stops, 1300, 99)).toBeUndefined();
  });

  it('nextStop excludes the exact 200 m boundary and picks the first beyond it', () => {
    expect(nextStop(stops, 800)).toBe(stops[1]);
    expect(nextStop(stops, 799.99)).toBe(stops[0]);
    expect(nextStop(stops, 1000)).toBe(stops[1]);
  });

  it('nextStop honors a custom radius', () => {
    expect(nextStop(stops, 1000, 400)).toBe(stops[2]);
    expect(nextStop(stops, 1000, 399)).toBe(stops[1]);
  });

  it.each([1800, 2000, 2201])('has no nextStop at the end of the route at %s', (position) => {
    expect(nextStop(stops, position)).toBeUndefined();
  });

  it('returns undefined for empty stop lists', () => {
    expect(stopAt([], 0)).toBeUndefined();
    expect(nextStop([], 0)).toBeUndefined();
  });
});

describe('buyMeal', () => {
  it.each([
    { specialty: false, satiety: 55, hydration: 40, stamina: 45 },
    { specialty: true, satiety: 72.5, hydration: 45, stamina: 47.5 },
  ])('pays and restores the correct meters, specialty=$specialty', (expected) => {
    const state = frozen(initial({ satiety: 20, hydration: 30, stamina: 40 }));
    const item = Object.freeze({ ...meal, specialty: expected.specialty });
    const result = buyMeal(state, item);
    if (!result.ok) throw new Error(`Unexpected meal failure: ${result.reason}`);
    expect(result.state).toEqual({
      ...state,
      moneyVnd: 1_950_000,
      satiety: expected.satiety,
      hydration: expected.hydration,
      stamina: expected.stamina,
    });
    const paid = spend(state, item.priceVnd);
    if (!paid.ok) throw new Error('Fixture must afford meal');
    expect(result.state).toEqual(eat(paid.state, item));
    expect(state).toEqual(initial({ satiety: 20, hydration: 30, stamina: 40 }));
  });

  it('clamps every meter to 100 and allows spending the last đồng', () => {
    const state = initial({ moneyVnd: 50_000, satiety: 99, hydration: 99, stamina: 99 });
    expect(buyMeal(state, { ...meal, specialty: true })).toEqual({
      ok: true,
      state: { ...state, moneyVnd: 0, satiety: 100, hydration: 100, stamina: 100 },
    });
  });

  it('returns insufficientFunds without eating or mutating state', () => {
    const state = frozen(initial({ moneyVnd: 49_999 }));
    expect(buyMeal(state, meal)).toEqual({ ok: false, reason: 'insufficientFunds' });
    expect(state).toEqual(initial({ moneyVnd: 49_999 }));
  });

  it('preserves the spend error type and message for a fractional price', () => {
    expect(() => buyMeal(initial(), { ...meal, priceVnd: 0.5 })).toThrow(
      new RangeError('amountVnd must be an integer'),
    );
  });
});

describe('stayOvernight', () => {
  it('sleeps from 20:00 to 06:00 next day, pays and caps 125 recovered stamina at 100', () => {
    const state = frozen(initial({ clockMin: 1200, stamina: 0 }));
    const result = stayOvernight(state, 250_000, phuot);
    if (!result.ok) throw new Error(`Unexpected lodging failure: ${result.reason}`);
    // 600 min = 10 h; sleeping consumes 8*10*.5 no and 12*10*.5 water.
    expect(result.state).toEqual({
      ...state,
      clockMin: 1800,
      stamina: 100,
      satiety: 40,
      hydration: 20,
      moneyVnd: 1_750_000,
    });
    const input: SimInput = {
      ...ride(0),
      speedKmh: 0,
      activity: 'sleeping',
      realDtS: (minutesUntil(state.clockMin, 360) * 60) / TIME_SCALE,
    };
    expect(result.state).toEqual(stepSim({ ...state, moneyVnd: 1_750_000 }, input, phuot).state);
    expect(state).toEqual(initial({ clockMin: 1200, stamina: 0 }));
  });

  it('honors a custom wake time and recovers 25 stamina over two hours', () => {
    const state = initial({ clockMin: 1200, stamina: 10 });
    expect(stayOvernight(state, 250_000, phuot, 1320)).toEqual({
      ok: true,
      state: {
        ...state,
        clockMin: 1320,
        stamina: 35,
        satiety: 72,
        hydration: 68,
        moneyVnd: 1_750_000,
      },
    });
  });

  it('returns insufficientFunds without paying or sleeping', () => {
    const state = frozen(initial({ clockMin: 1200, stamina: 0, moneyVnd: 249_999 }));
    expect(stayOvernight(state, 250_000, phuot)).toEqual({
      ok: false,
      reason: 'insufficientFunds',
    });
    expect(state).toEqual(initial({ clockMin: 1200, stamina: 0, moneyVnd: 249_999 }));
  });
});

describe('restBreak', () => {
  it('rests 30 game minutes, restores 7.5 stamina and consumes normal no/water for free', () => {
    const state = frozen(initial({ stamina: 40 }));
    expect(restBreak(state, 30, phuot)).toEqual({
      ...state,
      clockMin: 450,
      stamina: 47.5,
      satiety: 76,
      hydration: 74,
    });
    expect(state).toEqual(initial({ stamina: 40 }));
  });

  it('caps stamina and applies the difficulty hunger multiplier', () => {
    const state = initial({ stamina: 99 });
    const result = restBreak(state, 30, relaxed);
    expect(result.stamina).toBe(100);
    expect(result.satiety).toBeCloseTo(77.6, 10);
    expect(result.hydration).toBeCloseTo(76.4, 10);
    expect(result.moneyVnd).toBe(state.moneyVnd);
  });
});

describe('fastTravel', () => {
  it('returns notAllowed when the difficulty disables fast travel', () => {
    const state = frozen(initial());
    expect(fastTravel(state, 0, 10_000, flat, real)).toEqual({ ok: false, reason: 'notAllowed' });
    expect(state).toEqual(initial());
  });

  it.each([0, -1])('rejects a destination %s at or behind the start', (toM) => {
    const state = frozen(initial());
    expect(fastTravel(state, 0, toM, flat, phuot)).toEqual({ ok: false, reason: 'backward' });
    expect(state).toEqual(initial());
  });

  it('preflights fuel for the entire trip and leaves state unchanged on insufficientFuel', () => {
    const state = frozen(initial({ fuelL: 0.26 }));
    expect(fastTravel(state, 0, 10_000, flat, safePhuot)).toEqual({
      ok: false,
      reason: 'insufficientFuel',
    });
    expect(state).toEqual(initial({ fuelL: 0.26 }));
  });

  it.each([0, 0.1, 0.4])('relaxed is not blocked with only %s L', (fuelL) => {
    const result = fastTravel(initial({ fuelL }), 0, 10_000, flat, relaxed);
    if (!result.ok) throw new Error(`Relaxed trip rejected: ${result.reason}`);
    expect(result.arrivedM).toBe(10_000);
    expect(result.interrupted).toBe(false);
    expect(result.state.fuelL).toBe(fuelL);
    expect(result.events).toEqual([]);
  });

  it('travels flat 10 km at default 40 km/h in 15 game minutes using 0.27 L', () => {
    const state = frozen(initial({ odometerM: 1234 }));
    const result = fastTravel(state, 1000, 11_000, flat, safePhuot);
    if (!result.ok) throw new Error(`Unexpected travel failure: ${result.reason}`);
    expect(result.arrivedM).toBe(11_000);
    expect(result.interrupted).toBe(false);
    expect(result.events).toEqual([]);
    expect(result.state.clockMin).toBeCloseTo(435, 10);
    expect(result.state.fuelL).toBeCloseTo(3.73, 10);
    expect(result.state.odometerM).toBe(11_234);
    expect(result.state.stamina).toBeCloseTo(98.5, 10);
    expect(result.state.satiety).toBeCloseTo(78, 10);
    expect(result.state.hydration).toBeCloseTo(77, 10);
    // 10 * 2.7 / 100 = .27 L; TIME_SCALE only converts the simulated duration.
    expect(state.fuelL - result.state.fuelL).toBeCloseTo(
      (10 * SIM_CONSTANTS.baseFuelLPer100Km) / 100,
      10,
    );
    expect(state).toEqual(initial({ odometerM: 1234 }));
  });

  it('handles speed/load options and a shorter last step exactly like stepSim', () => {
    const state = initial();
    const result = fastTravel(state, 100, 700, flat, safePhuot, {
      speedKmh: 60,
      stepM: 250,
      loadKg: 20,
    });
    if (!result.ok) throw new Error(`Unexpected travel failure: ${result.reason}`);
    let expected = state;
    for (const distance of [250, 250, 100]) {
      expected = stepSim(expected, ride(distance, 60, 0, 20), safePhuot).state;
    }
    // .6 km * .027 * 1.125 * 1.1 = .0200475 L; .6/60 h = .6 min.
    expect(result.state.fuelL).toBeCloseTo(3.9799525, 10);
    expect(result.state.clockMin).toBeCloseTo(420.6, 10);
    expect(result.state).toEqual(expected);
    expect(result.arrivedM).toBe(700);
    expect(result.interrupted).toBe(false);
  });

  it('interpolates step endpoints on a slope and uses more fuel uphill than downhill', () => {
    const uphill = [
      { distM: 0, elevM: 0 },
      { distM: 2000, elevM: 200 },
    ];
    const downhill = [
      { distM: 0, elevM: 200 },
      { distM: 2000, elevM: 0 },
    ];
    const up = fastTravel(initial(), 500, 1500, uphill, safePhuot);
    const down = fastTravel(initial(), 500, 1500, downhill, safePhuot);
    if (!up.ok || !down.ok) throw new Error('Both slopes must be traversable');
    // 1 km * .027 * 1.8 = .0486; downhill clamps to .4 => .0108 L.
    expect(up.state.fuelL).toBeCloseTo(3.9514, 10);
    expect(down.state.fuelL).toBeCloseTo(3.9892, 10);
    expect(up.state.fuelL).toBeLessThan(down.state.fuelL);
  });

  it('preflights the slopes rather than assuming flat-road consumption', () => {
    const state = frozen(initial({ fuelL: 0.04 }));
    const points = [
      { distM: 0, elevM: 0 },
      { distM: 1000, elevM: 100 },
    ];
    expect(fuelUsedL(ride(1000, 40, 0.1), safePhuot)).toBeCloseTo(0.0486, 12);
    expect(fastTravel(state, 0, 1000, points, safePhuot)).toEqual({
      ok: false,
      reason: 'insufficientFuel',
    });
    expect(state).toEqual(initial({ fuelL: 0.04 }));
  });

  it('interrupts immediately after the first breakdown step and collects its events', () => {
    const state = frozen(initial());
    const difficulty = Object.freeze({ ...phuot, failureMul: 1_000_000 });
    const result = fastTravel(state, 1000, 11_000, flat, difficulty);
    if (!result.ok) throw new Error(`Unexpected travel failure: ${result.reason}`);
    const firstStep = stepSim(state, ride(250), difficulty);
    expect(result.interrupted).toBe(true);
    expect(result.arrivedM).toBe(1250);
    expect(result.arrivedM).toBeLessThan(11_000);
    expect(result.state).toEqual(firstStep.state);
    expect(result.events).toEqual(firstStep.events);
    expect(result.events).toContainEqual({ type: 'breakdown', fault: 'flatTyre' });
    expect(state).toEqual(initial());
  });

  it('interrupts immediately after exhaustion instead of completing the trip', () => {
    const state = initial({ stamina: 0.01 });
    const result = fastTravel(state, 0, 10_000, flat, safePhuot);
    if (!result.ok) throw new Error(`Unexpected travel failure: ${result.reason}`);
    expect(result.interrupted).toBe(true);
    expect(result.arrivedM).toBe(250);
    expect(result.state.stamina).toBe(0);
    expect(result.events).toEqual([{ type: 'exhausted' }]);
  });

  it('is deterministic without mutating state, route, difficulty or options', () => {
    const state = frozen(initial());
    const points = Object.freeze(flat.map((point) => Object.freeze({ ...point })));
    const difficulty = Object.freeze({ ...phuot });
    const opts = Object.freeze({ speedKmh: 40, stepM: 250, loadKg: 5 });
    const before = {
      state: { ...state, bike: { ...state.bike }, faults: [...state.faults] },
      points: points.map((point) => ({ ...point })),
      difficulty: { ...difficulty },
      opts: { ...opts },
    };
    const first = fastTravel(state, 100, 1010, points, difficulty, opts);
    if (!first.ok) throw new Error(`Unexpected travel failure: ${first.reason}`);
    expect(first).toEqual(fastTravel(state, 100, 1010, points, difficulty, opts));
    expect(first.state).not.toBe(state);
    expect({ state, points, difficulty, opts }).toEqual(before);
  });

  it('preserves traveled distance and a nondecreasing clock for successful trips (property)', () => {
    fc.assert(
      fc.property(
        fc.record({
          fromM: fc.integer({ min: 0, max: 5000 }),
          distanceM: fc.integer({ min: 1, max: 10_000 }),
          odometerM: fc.integer({ min: 0, max: 100_000 }),
          clockMin: fc.integer({ min: 0, max: 10_000 }),
          stamina: fc.integer({ min: 1, max: 100 }),
          seed: fc.integer({ min: 0, max: 0xffffffff }),
          stepM: fc.integer({ min: 50, max: 1000 }),
          failureMul: fc.constantFrom(0, 1, 1_000_000),
        }),
        ({ fromM, distanceM, odometerM, clockMin, stamina, seed, stepM, failureMul }) => {
          const state = frozen(initial({ odometerM, clockMin, stamina, rngSeed: seed }));
          const result = fastTravel(
            state,
            fromM,
            fromM + distanceM,
            flat,
            { ...phuot, failureMul },
            { stepM },
          );
          // These generated trips have enough fuel; do not let rejected trips pass vacuously.
          if (!result.ok) throw new Error(`Generated trip rejected: ${result.reason}`);
          expect(result.arrivedM).toBeGreaterThan(fromM);
          expect(result.arrivedM).toBeLessThanOrEqual(fromM + distanceM);
          expect(result.state.odometerM - odometerM).toBeCloseTo(result.arrivedM - fromM, 8);
          expect(result.state.clockMin).toBeGreaterThanOrEqual(clockMin);
        },
      ),
      { numRuns: 100, seed: 20261111 },
    );
  });
});
