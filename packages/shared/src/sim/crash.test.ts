import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { nextRandom } from './bike.ts';
import { applyCrash, crashTier, INJURY_MAX_STAMINA } from './crash.ts';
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
const relaxed: DifficultyParams = { ...phuot, id: 'relaxed', failuresEnabled: false };
const parts = ['tyre', 'brake', 'chain', 'oil'] as const;
const crashFaults: FaultId[] = ['flatTyre', 'brakeFade', 'brokenChain'];
const injuryRank: Record<InjuryLevel, number> = { none: 0, injured: 1, severe: 2 };
const staminaCaps: Record<InjuryLevel, number> = { none: 100, injured: 70, severe: 40 };
function initial(patch: Partial<SimState> = {}): SimState {
  return { ...createInitialState(phuot, 42, 1), stamina: 60, ...patch };
}
function copyState(state: SimState): SimState {
  return { ...state, bike: { ...state.bike }, faults: [...state.faults] };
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
    faults: fc.uniqueArray(fc.constantFrom<FaultId>(...crashFaults, 'overheat')),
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
    stamina: Math.min(state.stamina, staminaCaps[state.injury ?? 'none']),
  }));
const speed = fc.double({ min: 0, max: 150, noNaN: true, noDefaultInfinity: true });

function expectOneNewFault(before: SimState, result: ReturnType<typeof applyCrash>): void {
  expect(crashFaults).toContain(result.newFault);
  expect(before.faults).not.toContain(result.newFault);
  expect(result.state.faults).toHaveLength(before.faults.length + 1);
  expect(result.state.faults).toEqual([...before.faults, result.newFault]);
}

describe('T22E-3 crash acceptance', () => {
  it.each([
    [0, 'light'],
    [14.99, 'light'],
    [15, 'scrape'],
    [35, 'scrape'],
    [35.01, 'heavy'],
    [120, 'heavy'],
  ] as const)('1. crashTier boundary %s → %s', (impact, tier) => {
    expect(crashTier(impact)).toBe(tier);
  });
  it.each([-1, NaN, Infinity, -Infinity])('1. crashTier rejects %s with RangeError', (impact) => {
    expect(() => crashTier(impact)).toThrow(RangeError);
  });

  it.each([undefined, 'none', 'injured', 'severe'] as const)(
    '2. light 10 km/h preserves injury %s, stamina, faults and RNG; wears each part by 3',
    (injury) => {
      const state = initial({ injury, stamina: 30, faults: ['overheat'] });
      const result = applyCrash(state, 10, phuot);
      expect(result).toEqual({
        state: {
          ...state,
          bike: { tyre: 97, brake: 97, chain: 97, oil: 97 },
          clockMin: state.clockMin + 2,
        },
        tier: 'light',
        newFault: null,
        recoverMin: 2,
      });
    },
  );

  it('3. scrape 25 km/h wears by 10, costs 10 stamina and 5 minutes; disabled failures never draw RNG', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), (seed) => {
        const state = initial({ rngSeed: seed, injury: 'injured', faults: ['overheat'] });
        expect(applyCrash(state, 25, relaxed)).toEqual({
          state: {
            ...state,
            stamina: 50,
            bike: { tyre: 90, brake: 90, chain: 90, oil: 90 },
            clockMin: state.clockMin + 5,
          },
          tier: 'scrape',
          newFault: null,
          recoverMin: 5,
        });
      }),
      { seed: 2203, numRuns: 100 },
    );
  });
  it('3. scrape clamps 0.35 × failureMul to one and adds exactly one eligible new fault', () => {
    const state = initial({ faults: ['flatTyre', 'overheat'], injury: 'injured' });
    const result = applyCrash(state, 25, { ...phuot, failureMul: 100 });
    expectOneNewFault(state, result);
    expect(result.state.rngSeed).not.toBe(state.rngSeed);
    expect(result.state.injury).toBe('injured');
  });
  it('3. scrape uses the seeded 0.35 probability for both success and miss', () => {
    // These fixed seeds cover both sides without a statistical/flaky assertion.
    expect(nextRandom(1).value).toBeGreaterThanOrEqual(0.35);
    expect(nextRandom(7).value).toBeLessThan(0.35);
    for (const seed of [1, 7]) {
      const state = initial({ rngSeed: seed });
      const result = applyCrash(state, 25, phuot);
      if (nextRandom(seed).value < 0.35) expectOneNewFault(state, result);
      else {
        expect(result.newFault).toBeNull();
        expect(result.state.faults).toEqual(state.faults);
      }
      expect(result.state.rngSeed).not.toBe(seed);
    }
  });

  it('4. heavy 50 km/h wears by 25, costs 20 stamina, adds one fault and escalates injury', () => {
    const state = initial();
    const first = applyCrash(state, 50, phuot);
    expect(first.tier).toBe('heavy');
    expect(first.recoverMin).toBe(15);
    expect(first.state.bike).toEqual({ tyre: 75, brake: 75, chain: 75, oil: 75 });
    expect(first.state.stamina).toBe(40);
    expect(first.state.clockMin).toBe(state.clockMin + 15);
    expect(first.state.injury).toBe('injured');
    expectOneNewFault(state, first);
    const second = applyCrash(first.state, 50, phuot);
    expect(second.state.injury).toBe('severe');
    expectOneNewFault(first.state, second);
    const third = applyCrash(second.state, 50, phuot);
    expect(third.state.injury).toBe('severe');
    expectOneNewFault(second.state, third);
  });
  it('4. heavy with all three crash faults adds none and leaves faults and RNG unchanged', () => {
    const state = initial({ faults: [...crashFaults, 'overheat'] });
    const result = applyCrash(state, 50, phuot);
    expect(result.newFault).toBeNull();
    expect(result.state.faults).toEqual(state.faults);
    expect(result.state.rngSeed).toBe(state.rngSeed);
  });
  it('4. heavy with failures disabled still escalates injury but preserves faults and RNG', () => {
    const state = initial();
    const result = applyCrash(state, 50, relaxed);
    expect(result.state.injury).toBe('injured');
    expect(result.newFault).toBeNull();
    expect(result.state.faults).toEqual(state.faults);
    expect(result.state.rngSeed).toBe(state.rngSeed);
  });
  it('5. heavy from stamina 100 clamps to injured cap 70 after subtracting 20', () => {
    expect(applyCrash(initial({ stamina: 100 }), 50, phuot).state.stamina).toBe(70);
  });
  it('6. wearMul 2 doubles light wear to 6 and clamps a part starting at 1 to zero', () => {
    const state = initial({ bike: { tyre: 1, brake: 100, chain: 100, oil: 100 } });
    expect(applyCrash(state, 10, { ...phuot, wearMul: 2 }).state.bike).toEqual({
      tyre: 0,
      brake: 94,
      chain: 94,
      oil: 94,
    });
  });
  it('7. same state, speed and difficulty produce deep-equal results', () => {
    fc.assert(
      fc.property(validState, speed, (state, impact) => {
        const copy = copyState(state);
        expect(applyCrash(state, impact, phuot)).toEqual(applyCrash(copy, impact, phuot));
      }),
      { seed: 2207, numRuns: 100 },
    );
  });
  it('8. property: crash preserves resources, bounds meters, advances clock exactly and never reduces injury', () => {
    fc.assert(
      fc.property(validState, speed, (state, impact) => {
        const result = applyCrash(state, impact, phuot);
        const after = result.state;
        for (const part of parts) {
          expect(after.bike[part]).toBeGreaterThanOrEqual(0);
          expect(after.bike[part]).toBeLessThanOrEqual(100);
          expect(after.bike[part]).toBeLessThanOrEqual(state.bike[part]);
        }
        expect(after.stamina).toBeGreaterThanOrEqual(0);
        expect(after.stamina).toBeLessThanOrEqual(100);
        expect(after.stamina).toBeLessThanOrEqual(state.stamina);
        expect(after.stamina).toBeLessThanOrEqual(staminaCaps[after.injury ?? 'none']);
        expect(after.stamina).toBeLessThanOrEqual(INJURY_MAX_STAMINA[after.injury ?? 'none']);
        for (const field of [
          'fuelL',
          'moneyVnd',
          'odometerM',
          'satiety',
          'hydration',
          'startWeekday',
        ] as const)
          expect(after[field]).toBe(state[field]);
        const recovery = impact < 15 ? 2 : impact <= 35 ? 5 : 15;
        expect(result.recoverMin).toBe(recovery);
        expect(after.clockMin).toBe(state.clockMin + recovery);
        expect(injuryRank[after.injury ?? 'none']).toBeGreaterThanOrEqual(
          injuryRank[state.injury ?? 'none'],
        );
      }),
      { seed: 2208, numRuns: 300 },
    );
  });
  it('9. property: higher speed never decreases total wear or resulting injury rank', () => {
    fc.assert(
      fc.property(validState, speed, speed, (state, a, b) => {
        fc.pre(a !== b);
        const v1 = Math.min(a, b);
        const v2 = Math.max(a, b);
        const low = applyCrash(copyState(state), v1, relaxed).state;
        const high = applyCrash(copyState(state), v2, relaxed).state;
        const lowWear = parts.reduce((sum, part) => sum + state.bike[part] - low.bike[part], 0);
        const highWear = parts.reduce((sum, part) => sum + state.bike[part] - high.bike[part], 0);
        expect(highWear).toBeGreaterThanOrEqual(lowWear);
        expect(injuryRank[high.injury ?? 'none']).toBeGreaterThanOrEqual(
          injuryRank[low.injury ?? 'none'],
        );
      }),
      { seed: 2209, numRuns: 300 },
    );
  });
});
