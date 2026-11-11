import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  advanceClock,
  timeOfDay,
  isNight,
  weekday,
  minutesUntil,
  fuelUsedL,
  applyFuel,
  spend,
  refuel,
  callRescue,
} from './resources.ts';
import type { SimResult } from './types.ts';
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

function success(result: SimResult): SimState {
  if (!result.ok) throw new Error('Expected success: ' + result.reason);
  return result.state;
}
describe('clock', () => {
  it('advances twenty real seconds by one game minute', () =>
    expect(advanceClock(420, 20)).toBe(421));
  it('floors the minute and counts days', () =>
    expect(timeOfDay(1950.9)).toEqual({ day: 1, hour: 8, minute: 30 }));
  it.each([
    [329, true],
    [330, false],
    [1109, false],
    [1110, true],
    [2640, true],
  ])('night at %s is %s', (clock, expected) => expect(isNight(clock)).toBe(expected));
  it('wraps Saturday to Sunday on day one', () =>
    expect(weekday({ clockMin: 1440, startWeekday: 6 })).toBe(0));
  it.each([
    [420, 330, 1350],
    [330, 330, 1440],
    [1439, 0, 1],
  ])('next occurrence from %s to %s', (clock, target, expected) =>
    expect(minutesUntil(clock, target)).toBe(expected),
  );
});
describe('fuel', () => {
  it.each([
    [{}, 4.05],
    [{ speedKmh: 60 }, 4.55625],
    [{ speedKmh: 0 }, 6.075],
    [{ grade: 0.1 }, 7.29],
    [{ grade: -0.1 }, 1.62],
    [{ grade: 0.5 }, 10.125],
    [{ grade: -0.5 }, 1.62],
    [{ loadKg: 20 }, 4.455],
    [{ distanceM: 0 }, 0],
  ])('consumption for %j', (patch, expected) =>
    expect(fuelUsedL(input(patch), phuot)).toBeCloseTo(expected, 10),
  );
  it('uses real fuel multiplier', () => expect(fuelUsedL(input(), real)).toBeCloseTo(5.0625, 10));
  it.each([
    [phuot, 0.1, 0, true],
    [phuot, 0, 0, false],
    // 150 km relaxed burns 3.24 L, so 1 L would reach -2.24 L without the floor.
    [relaxed, 1, 0.4, false],
    [relaxed, 0.2, 0.2, false],
  ])('applies depletion and floor %j %s', (difficulty, fuelL, expected, outOfFuel) => {
    const before = freezeState(state({ fuelL }));
    const snapshot = { ...before, bike: { ...before.bike }, faults: [...before.faults] };
    expect(applyFuel(before, input(), difficulty)).toEqual({
      state: { ...before, fuelL: expected },
      outOfFuel,
    });
    expect(before).toEqual(snapshot);
  });
  it('fuel stays within the tank and never increases', () => {
    fc.assert(
      fc.property(
        finite(0, 4),
        finite(0, 1e6),
        fc.constantFrom(phuot, relaxed, real),
        (fuelL, distanceM, difficulty) => {
          const after = applyFuel(state({ fuelL }), input({ distanceM }), difficulty).state.fuelL;
          expect(after).toBeGreaterThanOrEqual(0);
          expect(after).toBeLessThanOrEqual(fuelL);
          expect(after).toBeLessThanOrEqual(4);
        },
      ),
    );
  });
  it('uphill consumes more than downhill', () => {
    fc.assert(
      fc.property(finite(1, 1e6), finite(0.001, 0.5), (distanceM, grade) => {
        expect(fuelUsedL(input({ distanceM, grade }), phuot)).toBeGreaterThan(
          fuelUsedL(input({ distanceM, grade: -grade }), phuot),
        );
      }),
    );
  });
  it('heavier load consumes more', () => {
    fc.assert(
      fc.property(finite(1, 1e6), finite(0, 100), finite(1, 100), (distanceM, loadKg, extra) => {
        expect(fuelUsedL(input({ distanceM, loadKg: loadKg + extra }), phuot)).toBeGreaterThan(
          fuelUsedL(input({ distanceM, loadKg }), phuot),
        );
      }),
    );
  });
});
describe('money', () => {
  it.each([0, 50_000, 200_000])('spends %s', (amount) => {
    const before = freezeState(state());
    expect(success(spend(before, amount))).toEqual({ ...before, moneyVnd: 200_000 - amount });
    expect(before.moneyVnd).toBe(200_000);
  });
  it('rejects insufficient funds without mutation', () => {
    const before = freezeState(state());
    const snapshot = { ...before, bike: { ...before.bike }, faults: [...before.faults] };
    expect(spend(before, 200_001)).toEqual({ ok: false, reason: 'insufficientFunds' });
    expect(before).toEqual(snapshot);
  });
  it.each([-1, 0.5])('rejects invalid amount %s as RangeError', (amount) => {
    expect(() => spend(state(), amount)).toThrow(RangeError);
  });
  it.each([
    [1, 200_000, 2, 3, 150_000],
    [1, 200_000, 10, 4, 125_000],
    [1, 10_000, 2, 1.4, 0],
  ])(
    'buys only affordable fuel within capacity',
    (fuelL, moneyVnd, liters, expectedFuel, expectedMoney) => {
      const before = freezeState(state({ fuelL, moneyVnd }));
      const after = success(refuel(before, liters, 25_000));
      expect(after.fuelL).toBeCloseTo(expectedFuel, 10);
      expect(after).toEqual({ ...before, fuelL: after.fuelL, moneyVnd: expectedMoney });
      expect(before).toEqual(state({ fuelL, moneyVnd }));
    },
  );
  it('reports full tank', () =>
    expect(refuel(state(), 1, 25_000)).toEqual({ ok: false, reason: 'tankFull' }));
  it('reports no money', () =>
    expect(refuel(state({ fuelL: 1, moneyVnd: 0 }), 1, 25_000)).toEqual({
      ok: false,
      reason: 'insufficientFunds',
    }));
  it.each([
    [0, 1],
    [3.5, 4],
    [4, 4],
  ])('rescue adds one liter capped at four', (fuelL, expected) => {
    const before = freezeState(state({ fuelL }));
    expect(success(callRescue(before, 50_000))).toEqual({
      ...before,
      fuelL: expected,
      moneyVnd: 150_000,
    });
    expect(before).toEqual(state({ fuelL }));
  });
  it('rescue fails without funds', () => {
    const before = freezeState(state({ moneyVnd: 10 }));
    expect(callRescue(before, 11)).toEqual({ ok: false, reason: 'insufficientFunds' });
    expect(before.moneyVnd).toBe(10);
  });
  it('splitting a purchase into tiny pieces never yields free fuel', () => {
    let current = state({ fuelL: 0, moneyVnd: 1 });
    for (let i = 0; i < 1000; i++) {
      const result = refuel(current, 0.00001, 25_000);
      if (!result.ok) break;
      expect(result.state.moneyVnd).toBeLessThan(current.moneyVnd);
      current = result.state;
    }
    expect(current.moneyVnd).toBe(0);
    expect(current.fuelL).toBeLessThanOrEqual(0.00001);
  });
  it('money remains a nonnegative integer after transactions', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        finite(0, 4),
        finite(0.01, 10),
        fc.integer({ min: 1, max: 100_000 }),
        (moneyVnd, amount, fuelL, liters, price) => {
          const before = freezeState(state({ moneyVnd, fuelL }));
          for (const result of [
            spend(before, amount),
            refuel(before, liters, price),
            callRescue(before, amount),
          ]) {
            const balance = result.ok ? result.state.moneyVnd : before.moneyVnd;
            expect(balance).toBeGreaterThanOrEqual(0);
            expect(Number.isInteger(balance)).toBe(true);
          }
        },
      ),
    );
  });
});
