import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  applyWear,
  failureProbability,
  nextRandom,
  repairAtShop,
  repairWithKit,
  rollFailures,
} from './bike.ts';
import type { DifficultyParams, FaultId, PartId, SimInput, SimState } from './types.ts';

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
const input: SimInput = {
  realDtS: 30,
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
const parts: PartId[] = ['tyre', 'brake', 'chain', 'oil'];
const faults: FaultId[] = ['flatTyre', 'brakeFade', 'brokenChain', 'overheat'];
const pairs: [PartId, FaultId][] = [
  ['tyre', 'flatTyre'],
  ['brake', 'brakeFade'],
  ['chain', 'brokenChain'],
  ['oil', 'overheat'],
];

function initial(): SimState {
  return {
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
}

function cloneState(state: SimState): SimState {
  return { ...state, bike: { ...state.bike }, faults: [...state.faults] };
}

function freezeState(state: SimState): SimState {
  Object.freeze(state.bike);
  Object.freeze(state.faults);
  return Object.freeze(state);
}

// Reference: bryc, public-domain mulberry32 implementation:
// https://github.com/bryc/code/blob/master/jshash/PRNGs.md#mulberry32
// Expose the additive state as uint32 so a returned seed resumes the same stream.
function referenceRandom(seed: number): { value: number; seed: number } {
  const nextSeed = (seed + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextSeed ^ (nextSeed >>> 15), nextSeed | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, seed: nextSeed };
}

function seedAfter(seed: number, draws: number): number {
  for (let i = 0; i < draws; i++) seed = referenceRandom(seed).seed;
  return seed;
}

describe('nextRandom', () => {
  it('pins the first three mulberry32 outputs and continuation seeds from seed 1', () => {
    const expected = [
      { value: 0.6270739405881613, seed: 1831565814 },
      { value: 0.002735721180215478, seed: 3663131627 },
      { value: 0.5274470399599522, seed: 1199730144 },
    ];
    let seed = 1;
    for (const draw of expected) {
      expect(referenceRandom(seed)).toEqual(draw);
      expect(nextRandom(seed)).toEqual(draw);
      seed = draw.seed;
    }
  });

  it('is deterministic, stays in [0,1), and returns uint32 seeds across wraparound', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), (start) => {
        let seed = start;
        for (let i = 0; i < 20; i++) {
          const draw = nextRandom(seed);
          expect(draw).toEqual(nextRandom(seed));
          expect(draw).toEqual(referenceRandom(seed));
          expect(draw.value).toBeGreaterThanOrEqual(0);
          expect(draw.value).toBeLessThan(1);
          expect(draw.seed).toBe(draw.seed >>> 0);
          seed = draw.seed;
        }
      }),
    );
  });
});

describe('applyWear', () => {
  it('wears all four parts over 10 flat km without mutating the state', () => {
    const state = freezeState(initial());
    const result = applyWear(
      state,
      Object.freeze({ ...input, distanceM: 10_000 }),
      Object.freeze(phuot),
    );
    expect(result).not.toBe(state);
    expect(result.bike.tyre).toBeCloseTo(99, 12);
    expect(result.bike.chain).toBeCloseTo(99.2, 12);
    expect(result.bike.oil).toBeCloseTo(98.5, 12);
    expect(result.bike.brake).toBeCloseTo(99.5, 12);
    expect(result).toEqual({ ...state, bike: result.bike });
    expect(state).toEqual(initial());
  });

  it.each([
    [-0.1, 98.95],
    [0.1, 99.45],
    [0, 99.45],
  ])('uses downhill-only brake wear at grade %s', (grade, expectedBrake) => {
    const result = applyWear(initial(), { ...input, brake: 0.5, grade }, phuot);
    // 0.05 + 0.5 * (1 + 10 * 0.1) = 1.05 on the descent.
    expect(result.bike.brake).toBeCloseTo(expectedBrake, 12);
  });

  it('multiplies every wear rate by wearMul 1.5', () => {
    const result = applyWear(
      initial(),
      { ...input, distanceM: 10_000 },
      { ...phuot, wearMul: 1.5 },
    );
    expect(result.bike).toEqual({ tyre: 98.5, brake: 99.25, chain: 98.8, oil: 97.75 });
  });

  it('clamps worn parts to zero', () => {
    const state = { ...initial(), bike: { tyre: 0.01, brake: 0.01, chain: 0.01, oil: 0.01 } };
    expect(applyWear(state, input, phuot).bike).toEqual({ tyre: 0, brake: 0, chain: 0, oil: 0 });
  });

  it('does not wear parts at zero distance, even while braking downhill', () => {
    const state = freezeState(initial());
    expect(applyWear(state, { ...input, distanceM: 0, brake: 1, grade: -1 }, phuot)).toEqual(state);
  });
});

describe('failureProbability', () => {
  it.each(parts)('uses condition and difficulty for %s', (part) => {
    expect(failureProbability(part, 100, 1, 0, 0, phuot)).toBeCloseTo(0.0015, 14);
    expect(failureProbability(part, 0, 1, 0, 0, phuot)).toBeCloseTo(0.006, 14);
    expect(failureProbability(part, 100, 1, 0, 0, { ...phuot, failureMul: 2 })).toBeCloseTo(
      0.003,
      14,
    );
  });

  it('increases only brake risk for downhill braking', () => {
    expect(failureProbability('brake', 100, 1, 1, -0.1, phuot)).toBeCloseTo(0.003, 14);
    expect(failureProbability('brake', 100, 1, 1, 0.1, phuot)).toBeCloseTo(0.0015, 14);
    for (const part of ['tyre', 'chain', 'oil'] as const) {
      expect(failureProbability(part, 100, 1, 1, -0.1, phuot)).toBeCloseTo(0.0015, 14);
    }
  });

  it.each(parts)('returns zero for zero km and compounds risk over two km for %s', (part) => {
    expect(failureProbability(part, 0, 0, 1, -0.1, phuot)).toBe(0);
    expect(failureProbability(part, 100, 2, 0, 0, phuot)).toBeCloseTo(0.00299775, 14);
    expect(failureProbability(part, 100, 0.5, 0, 0, phuot)).toBeCloseTo(1 - Math.sqrt(0.9985), 14);
  });

  it.each(parts)('clamps a probability above one for %s', (part) => {
    expect(failureProbability(part, 100, 1, 0, 0, { ...phuot, failureMul: 1_000_000 })).toBe(1);
  });
});

describe('rollFailures', () => {
  it('does not roll or change the seed when failures are disabled', () => {
    const state = freezeState(initial());
    expect(
      rollFailures(state, input, { ...phuot, failuresEnabled: false, failureMul: 1_000_000 }),
    ).toEqual({ state, newFaults: [] });
  });

  it('does not roll at zero distance', () => {
    const state = freezeState(initial());
    expect(
      rollFailures(state, { ...input, distanceM: 0 }, { ...phuot, failureMul: 1_000_000 }),
    ).toEqual({ state, newFaults: [] });
  });

  it('adds all certain faults in part order and advances the seed four times', () => {
    const state = freezeState(initial());
    const result = rollFailures(state, input, { ...phuot, failureMul: 1_000_000 });
    expect(result).toEqual({
      state: { ...state, faults, rngSeed: seedAfter(1, 4) },
      newFaults: faults,
    });
    expect(state).toEqual(initial());
  });

  it.each(
    ([[], ['flatTyre'], ['brakeFade', 'overheat'], faults] satisfies FaultId[][]).map(
      (existing) => ({ existing }),
    ),
  )('skips draws for existing faults without duplicates: $existing', ({ existing }) => {
    const state = freezeState({ ...initial(), faults: [...existing] });
    const newFaults = faults.filter((fault) => !existing.includes(fault));
    const result = rollFailures(state, input, { ...phuot, failureMul: 1_000_000 });
    expect(result).toEqual({
      state: {
        ...state,
        faults: [...existing, ...newFaults],
        rngSeed: seedAfter(1, newFaults.length),
      },
      newFaults,
    });
  });

  it('draws even when probability is zero, provided the part is not already faulted', () => {
    const state = freezeState(initial());
    expect(rollFailures(state, input, { ...phuot, failureMul: 0 })).toEqual({
      state: { ...state, rngSeed: seedAfter(1, 4) },
      newFaults: [],
    });
  });

  it('uses the supplied condition without applying wear itself', () => {
    // First random value .62707 lies between pristine p=.165 and worn p=.66.
    const difficulty = { ...phuot, failureMul: 110, wearMul: 1000 };
    const pristine = freezeState(initial());
    const worn = freezeState({ ...initial(), bike: { ...initial().bike, tyre: 0 } });
    const first = rollFailures(pristine, input, difficulty);
    const second = rollFailures(worn, input, difficulty);
    expect(first.newFaults).not.toContain('flatTyre');
    expect(second.newFaults).toContain('flatTyre');
    expect(first.state.bike).toEqual(pristine.bike);
    expect(second.state.bike).toEqual(worn.bike);
    expect(first.state.rngSeed).toBe(seedAfter(1, 4));
    expect(second.state.rngSeed).toBe(seedAfter(1, 4));
    expect(rollFailures(worn, input, difficulty)).toEqual(second);
  });
});

describe('repairs', () => {
  it.each(pairs)('kit repairs %s and removes only %s', (part, fault) => {
    const otherFaults = faults.filter((entry) => entry !== fault);
    const state = freezeState({
      ...initial(),
      bike: { ...initial().bike, [part]: 10 },
      faults: [...faults],
    });
    const result = repairWithKit(state, fault);
    expect(result).toEqual({
      ok: true,
      state: { ...state, bike: { ...state.bike, [part]: 50 }, faults: otherFaults },
    });
    expect(state.bike[part]).toBe(10);
    expect(state.faults).toEqual(faults);
  });

  it.each(pairs)('kit preserves condition 70 for %s', (part, fault) => {
    const state = freezeState({
      ...initial(),
      bike: { ...initial().bike, [part]: 70 },
      faults: [fault],
    });
    expect(repairWithKit(state, fault)).toEqual({ ok: true, state: { ...state, faults: [] } });
  });

  it.each(pairs)('shop repairs %s to 100 and pays the exact price', (part, fault) => {
    const state = freezeState({
      ...initial(),
      moneyVnd: 50_000,
      bike: { ...initial().bike, [part]: 12 },
      faults: [...faults],
    });
    expect(repairAtShop(state, fault, 50_000)).toEqual({
      ok: true,
      state: {
        ...state,
        moneyVnd: 0,
        bike: { ...state.bike, [part]: 100 },
        faults: faults.filter((entry) => entry !== fault),
      },
    });
    expect(state.moneyVnd).toBe(50_000);
    expect(state.bike[part]).toBe(12);
    expect(state.faults).toEqual(faults);
  });

  it('rejects an unaffordable shop repair without changing state', () => {
    const state = freezeState({ ...initial(), moneyVnd: 99, faults: ['flatTyre'] });
    const before = cloneState(state);
    expect(repairAtShop(state, 'flatTyre', 100)).toEqual({
      ok: false,
      reason: 'insufficientFunds',
    });
    expect(state).toEqual(before);
  });

  it.each(faults)('rejects repairs of absent fault %s', (fault) => {
    const state = freezeState(initial());
    expect(repairWithKit(state, fault)).toEqual({ ok: false, reason: 'notFaulted' });
    expect(repairAtShop(state, fault, 100)).toEqual({ ok: false, reason: 'notFaulted' });
    expect(state).toEqual(initial());
  });
});
