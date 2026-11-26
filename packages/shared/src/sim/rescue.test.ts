import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { INJURY_MAX_STAMINA } from './crash.ts';
import { applyCliffRescue } from './rescue.ts';
import { createInitialState } from './step.ts';
import type { DifficultyParams, FaultId, InjuryLevel, SimState } from './types.ts';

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
const parts = ['tyre', 'brake', 'chain', 'oil'] as const;
const rescue = { minutes: 150, priceVnd: 400_000 };
function initial(patch: Partial<SimState> = {}): SimState {
  return {
    ...createInitialState(phuot, 42, 1),
    stamina: 60,
    bike: { tyre: 100, brake: 100, chain: 100, oil: 100 },
    faults: ['overheat'],
    odometerM: 1234,
    ...patch,
  };
}
function copyState(state: SimState): SimState {
  return { ...state, bike: { ...state.bike }, faults: [...state.faults] };
}
function expectRescued(state: SimState, difficulty: DifficultyParams = phuot): void {
  const before = copyState(state);
  const paidVnd = Math.min(state.moneyVnd, rescue.priceVnd);
  const expected = {
    state: {
      ...state,
      clockMin: state.clockMin + 150,
      moneyVnd: state.moneyVnd - paidVnd,
      bike: { tyre: 50, brake: 50, chain: 50, oil: 50 },
      injury: 'severe',
      stamina: Math.min(state.stamina, 40),
    },
    tripOver: false,
    paidVnd,
  };
  expect(applyCliffRescue(state, difficulty, rescue)).toEqual(expected);
  expect(state).toEqual(before);
}
const meter = fc.integer({ min: 0, max: 100 });
const validState = fc
  .record({
    clockMin: fc.integer({ min: 420, max: 1_000_000 }),
    startWeekday: fc.integer({ min: 0, max: 6 }),
    fuelL: fc.double({ min: 0, max: 4, noNaN: true, noDefaultInfinity: true }),
    stamina: meter,
    satiety: meter,
    hydration: meter,
    bike: fc.record({ tyre: meter, brake: meter, chain: meter, oil: meter }),
    faults: fc.uniqueArray(
      fc.constantFrom<FaultId>('flatTyre', 'brakeFade', 'brokenChain', 'overheat'),
    ),
    moneyVnd: fc.integer({ min: 0, max: 1_000_000_000 }),
    rngSeed: fc.integer({ min: 0, max: 0xffffffff }),
    odometerM: fc.integer({ min: 0, max: 1_000_000_000 }),
    injury: fc.option(fc.constantFrom<InjuryLevel>('none', 'injured', 'severe'), {
      nil: undefined,
    }),
  })
  .map((state): SimState => ({
    ...createInitialState(phuot, state.rngSeed, 1),
    ...state,
    stamina: Math.min(state.stamina, INJURY_MAX_STAMINA[state.injury ?? 'none']),
  }));

describe('T22E-4 cliff rescue acceptance', () => {
  it('9. healthy phuot pays 400000 of 2000000, loses 50 per part and gets severe injury', () => {
    expect(INJURY_MAX_STAMINA.severe).toBe(40);
    for (const stamina of [20, 60, 100]) {
      expectRescued(initial({ moneyVnd: 2_000_000, injury: 'none', stamina }));
    }
  });

  it('10. insufficient money still gets full rescue and pays only the remaining 100000', () => {
    const state = initial({ moneyVnd: 100_000 });
    expectRescued(state);
    const result = applyCliffRescue(state, phuot, rescue);
    expect(result.state.moneyVnd).toBe(0);
    expect(result.paidVnd).toBe(100_000);
  });

  it('11. real already severe ends trip: only clock changes and no payment is taken', () => {
    const state = initial({ injury: 'severe', stamina: 35 });
    const before = copyState(state);
    expect(applyCliffRescue(state, { ...phuot, id: 'real' }, rescue)).toEqual({
      state: { ...state, clockMin: state.clockMin + rescue.minutes },
      tripOver: true,
      paidVnd: 0,
    });
    expect(state).toEqual(before);
  });

  it('11. real injured/healthy/legacy and phuot severe receive rescue without ending trip', () => {
    for (const injury of ['none', 'injured'] as const) {
      expectRescued(initial({ injury }), { ...phuot, id: 'real' });
    }
    const legacy = initial();
    delete legacy.injury;
    expectRescued(legacy, { ...phuot, id: 'real' });
    expectRescued(initial({ injury: 'severe', stamina: 35 }));
  });

  it('12. wearMul 2 subtracts 100 from every part and clamps at zero', () => {
    const state = initial({ bike: { tyre: 100, brake: 75, chain: 1, oil: 0 } });
    const result = applyCliffRescue(state, { ...phuot, wearMul: 2 }, rescue);
    expect(result.state.bike).toEqual({ tyre: 0, brake: 0, chain: 0, oil: 0 });
    expect(result.state.injury).toBe('severe');
    expect(result.tripOver).toBe(false);
  });

  it('13. negative/nonfinite minutes or price and fractional price throw RangeError', () => {
    for (const invalid of [-1, NaN, Infinity, -Infinity]) {
      for (const difficulty of [phuot, { ...phuot, id: 'real' } as const]) {
        const state = initial({ injury: 'severe', stamina: 30 });
        expect(() => applyCliffRescue(state, difficulty, { ...rescue, minutes: invalid })).toThrow(
          RangeError,
        );
        expect(() => applyCliffRescue(state, difficulty, { ...rescue, priceVnd: invalid })).toThrow(
          RangeError,
        );
      }
    }
    expect(() => applyCliffRescue(initial(), phuot, { ...rescue, priceVnd: 1.5 })).toThrow(
      RangeError,
    );
  });

  it('14. property: exact payment, nonincreasing parts, capped stamina and unchanged resources', () => {
    fc.assert(
      fc.property(
        validState,
        fc.constantFrom<DifficultyParams['id']>('relaxed', 'phuot', 'real'),
        fc.integer({ min: 0, max: 600 }),
        fc.integer({ min: 0, max: 5_000_000 }),
        fc.constantFrom(0, 1, 2),
        (state, id, minutes, priceVnd, wearMul) => {
          const before = copyState(state);
          const result = applyCliffRescue(state, { ...phuot, id, wearMul }, { minutes, priceVnd });
          const after = result.state;
          const tripOver = id === 'real' && (state.injury ?? 'none') === 'severe';
          expect(result.tripOver).toBe(tripOver);
          expect(after.clockMin).toBe(state.clockMin + minutes);
          expect(result.paidVnd).toBe(tripOver ? 0 : Math.min(state.moneyVnd, priceVnd));
          expect(after.moneyVnd).toBeGreaterThanOrEqual(0);
          expect(after.moneyVnd).toBe(state.moneyVnd - result.paidVnd);
          for (const part of parts) {
            expect(after.bike[part]).toBeLessThanOrEqual(state.bike[part]);
            expect(after.bike[part]).toBe(
              tripOver ? state.bike[part] : Math.max(0, state.bike[part] - 50 * wearMul),
            );
          }
          if (tripOver) {
            expect(after).toEqual({ ...state, clockMin: state.clockMin + minutes });
          } else {
            expect(after.injury).toBe('severe');
            expect(after.stamina).toBeLessThanOrEqual(40);
            expect(after.stamina).toBe(Math.min(state.stamina, 40));
          }
          for (const field of [
            'fuelL',
            'satiety',
            'hydration',
            'odometerM',
            'faults',
            'rngSeed',
            'startWeekday',
          ] as const) {
            expect(after[field]).toEqual(state[field]);
          }
          expect(state).toEqual(before);
        },
      ),
      { seed: 22414, numRuns: 300 },
    );
  });
});
