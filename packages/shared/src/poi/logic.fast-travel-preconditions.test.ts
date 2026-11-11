import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { repairAtShop } from '../sim/bike.ts';
import { createInitialState } from '../sim/step.ts';
import type { DifficultyParams, FaultId, SimState } from '../sim/types.ts';
import { fastTravel, restBreak } from './logic.ts';

// Transcribed from docs/sim-design.md; shared never depends on content.
const phuot: DifficultyParams = {
  id: 'phuot',
  fuelMul: 1,
  staminaMul: 1,
  hungerMul: 1,
  wearMul: 1,
  failureMul: 0,
  fuelCanRunOut: true,
  failuresEnabled: true,
  fastTravel: true,
  startMoneyVnd: 2_000_000,
};
const real: DifficultyParams = { ...phuot, id: 'real', fastTravel: false };
const faults: FaultId[] = ['flatTyre', 'brakeFade', 'brokenChain', 'overheat'];
const flat = [
  { distM: 0, elevM: 100 },
  { distM: 10_000, elevM: 100 },
];

function initial(overrides: Partial<SimState> = {}): SimState {
  return { ...createInitialState(phuot, 1, 3), ...overrides };
}

function copyState(state: SimState): SimState {
  return { ...state, bike: { ...state.bike }, faults: [...state.faults] };
}

function expectBlocked(
  state: SimState,
  reason: 'bikeFaulted' | 'exhausted' | 'notAllowed' | 'backward',
  difficulty = phuot,
  toM = 10_000,
) {
  const before = copyState(state);
  Object.freeze(state.bike);
  Object.freeze(state.faults);
  Object.freeze(state);
  const result = fastTravel(state, 0, toM, flat, difficulty);
  expect(state).toEqual(before);
  expect(result).toEqual({ ok: false, reason });
}

describe('fastTravel preconditions', () => {
  it.each(faults)('blocks existing %s without changing state', (fault) => {
    expectBlocked(initial({ faults: [fault] }), 'bikeFaulted');
  });

  it.each([0, -0.1])('blocks stamina %s without changing state', (stamina) => {
    expectBlocked(initial({ stamina }), 'exhausted');
  });

  it('allows stamina 0.1 to begin travel and then interrupts on exhaustion', () => {
    const result = fastTravel(initial({ stamina: 0.1 }), 0, 10_000, flat, phuot);
    if (!result.ok) throw new Error(`Unexpected rejection: ${result.reason}`);
    expect(result.arrivedM).toBe(750);
    expect(result.interrupted).toBe(true);
    expect(result.state.stamina).toBe(0);
    expect(result.events).toEqual([{ type: 'exhausted' }]);
  });

  it.each([
    { faults: ['brokenChain'] as FaultId[] },
    { stamina: 0 },
    { faults: ['brokenChain'] as FaultId[], stamina: 0, fuelL: 0 },
  ])('prioritizes Real difficulty over state $faults $stamina', (overrides) => {
    expectBlocked(initial(overrides), 'notAllowed', real);
  });

  it('prioritizes notAllowed over backward', () => {
    expectBlocked(initial({ faults: ['brokenChain'], stamina: 0 }), 'notAllowed', real, 0);
  });

  it.each([0, -1])('prioritizes backward destination %s over state preconditions', (toM) => {
    expectBlocked(initial({ faults: ['brokenChain'], stamina: 0 }), 'backward', phuot, toM);
  });

  it('prioritizes bike faults over exhaustion and insufficient fuel', () => {
    expectBlocked(initial({ faults: ['flatTyre'], stamina: 0, fuelL: 0 }), 'bikeFaulted');
  });

  it('prioritizes exhaustion over insufficient fuel', () => {
    expectBlocked(initial({ stamina: 0, fuelL: 0 }), 'exhausted');
  });

  it('blocks retry after breakdown until every fault is repaired at a shop', () => {
    const result = fastTravel(initial(), 0, 10_000, flat, {
      ...phuot,
      failureMul: 1_000_000,
    });
    if (!result.ok) throw new Error(`Unexpected rejection: ${result.reason}`);
    expect(result.interrupted).toBe(true);
    expect(result.arrivedM).toBe(250);
    expect(result.state.faults).toEqual(faults);
    expect(result.events).toEqual(faults.map((fault) => ({ type: 'breakdown', fault })));
    const before = copyState(result.state);
    expect(fastTravel(result.state, result.arrivedM, 10_000, flat, phuot)).toEqual({
      ok: false,
      reason: 'bikeFaulted',
    });
    expect(result.state).toEqual(before);
    let repaired = result.state;
    for (const fault of faults) {
      const repair = repairAtShop(repaired, fault, 100_000);
      if (!repair.ok) throw new Error(`Unexpected repair failure: ${repair.reason}`);
      repaired = repair.state;
      if (repaired.faults.length) expectBlocked(repaired, 'bikeFaulted');
    }
    expect(repaired.faults).toEqual([]);
    expect(repaired.moneyVnd).toBe(before.moneyVnd - 400_000);
    const resumed = fastTravel(repaired, result.arrivedM, 10_000, flat, phuot);
    if (!resumed.ok) throw new Error(`Unexpected rejection after repair: ${resumed.reason}`);
    expect(resumed.interrupted).toBe(false);
    expect(resumed.arrivedM).toBe(10_000);
  });

  it('blocks retry after exhaustion and allows travel after resting', () => {
    const result = fastTravel(initial({ stamina: 0.1 }), 0, 10_000, flat, phuot);
    if (!result.ok) throw new Error(`Unexpected rejection: ${result.reason}`);
    expect(result.interrupted).toBe(true);
    expect(result.events).toEqual([{ type: 'exhausted' }]);
    const before = copyState(result.state);
    expect(fastTravel(result.state, result.arrivedM, 10_000, flat, phuot)).toEqual({
      ok: false,
      reason: 'exhausted',
    });
    expect(result.state).toEqual(before);
    const rested = restBreak(result.state, 30, phuot);
    const resumed = fastTravel(rested, result.arrivedM, 10_000, flat, phuot);
    if (!resumed.ok) throw new Error(`Unexpected rejection after rest: ${resumed.reason}`);
    expect(resumed.interrupted).toBe(false);
    expect(resumed.arrivedM).toBe(10_000);
  });

  it('blocks nonempty fault combinations regardless of fuel, stamina and RNG seed', () => {
    fc.assert(
      fc.property(
        fc.subarray(faults, { minLength: 1 }),
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 0, max: 4 }),
        fc.integer({ min: 0, max: 0xffffffff }),
        (faults, stamina, fuelL, rngSeed) => {
          expectBlocked(initial({ faults, stamina, fuelL, rngSeed }), 'bikeFaulted');
        },
      ),
    );
  });
});
