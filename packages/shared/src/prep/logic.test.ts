import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { nextRandom, repairWithKit } from '../sim/bike.ts';
import { eat } from '../sim/body.ts';
import { createInitialState } from '../sim/step.ts';
import { SIM_CONSTANTS } from '../sim/types.ts';
import type { BikeCondition, DifficultyParams, FaultId, PartId, SimState } from '../sim/types.ts';
import {
  addItem,
  effectiveDifficulty,
  finalizePrep,
  hasItem,
  maintenanceCost,
  packTotals,
  removeItem,
  rentalCondition,
  useItem,
} from './logic.ts';
import type {
  BikeOption,
  FinalizePrepInput,
  Inventory,
  ItemDef,
  ItemId,
  MaintenancePrices,
  PackLimits,
} from './types.ts';

// Fixtures copied from docs/prep-design.md; shared must not depend on content.
const catalog: readonly ItemDef[] = [
  { id: 'raincoat', priceVnd: 60_000, volumeL: 2, weightKg: 0.5, maxCount: 1, consumable: false },
  { id: 'patch-kit', priceVnd: 80_000, volumeL: 1, weightKg: 0.6, maxCount: 3, consumable: true },
  { id: 'tool-kit', priceVnd: 150_000, volumeL: 2, weightKg: 1.5, maxCount: 2, consumable: true },
  { id: 'fuel-can', priceVnd: 45_000, volumeL: 1.5, weightKg: 1.2, maxCount: 3, consumable: true },
  { id: 'water', priceVnd: 15_000, volumeL: 1.5, weightKg: 1.6, maxCount: 4, consumable: true },
  { id: 'dry-food', priceVnd: 30_000, volumeL: 1, weightKg: 0.4, maxCount: 5, consumable: true },
  {
    id: 'warm-jacket',
    priceVnd: 250_000,
    volumeL: 6,
    weightKg: 1.2,
    maxCount: 1,
    consumable: false,
  },
  { id: 'first-aid', priceVnd: 70_000, volumeL: 1, weightKg: 0.3, maxCount: 2, consumable: true },
  {
    id: 'power-bank',
    priceVnd: 200_000,
    volumeL: 0.5,
    weightKg: 0.4,
    maxCount: 1,
    consumable: false,
  },
  { id: 'camera', priceVnd: 0, volumeL: 1, weightKg: 0.8, maxCount: 1, consumable: false },
];
const wave: BikeOption = {
  id: 'wave',
  rentalVnd: 300_000,
  fuelMul: 1,
  wearMul: 1,
  params: {
    maxSpeedMps: 16.7,
    accelMps2: 1.5,
    brakeDecelMps2: 5,
    dragDecelMps2: 0.3,
    gradeSpeedFactor: 3,
    steerRateMps: 1.5,
    maxLeanRad: 0.5,
    leanRatePerS: 1,
  },
};
const exciter: BikeOption = {
  id: 'exciter',
  rentalVnd: 500_000,
  fuelMul: 1.25,
  wearMul: 1,
  params: { ...wave.params, maxSpeedMps: 22.2, accelMps2: 2.2, gradeSpeedFactor: 3 },
};
const xr150: BikeOption = {
  id: 'xr150',
  rentalVnd: 900_000,
  fuelMul: 1.35,
  wearMul: 0.7,
  params: { ...wave.params, maxSpeedMps: 19.4, accelMps2: 1.9, gradeSpeedFactor: 2 },
};
const prices: MaintenancePrices = { tyre: 80_000, brake: 60_000, chain: 70_000, oil: 100_000 };
const limits: PackLimits = { volumeL: 40, weightKg: 15 };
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
const parts: PartId[] = ['tyre', 'brake', 'chain', 'oil'];
const sampleBag: Inventory = { raincoat: 1, water: 2, 'tool-kit': 1 };

function prep(patch: Partial<FinalizePrepInput> = {}): FinalizePrepInput {
  return {
    difficulty: phuot,
    seed: 1,
    startWeekday: 6,
    bike: wave,
    maintain: [],
    inventory: {},
    catalog,
    limits,
    maintenancePrices: prices,
    ...patch,
  };
}
function state(patch: Partial<SimState> = {}): SimState {
  return { ...createInitialState(phuot, 1, 6), ...patch };
}
function freezeState(value: SimState): SimState {
  Object.freeze(value.bike);
  Object.freeze(value.faults);
  return Object.freeze(value);
}
function referenceRental(seed: number): BikeCondition {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  const bike: BikeCondition = { tyre: 0, brake: 0, chain: 0, oil: 0 };
  for (const part of parts) {
    const draw = nextRandom(s);
    s = draw.seed;
    bike[part] = 70 + Math.floor(draw.value * 31);
  }
  return bike;
}

// Independent sums avoid using packTotals as an oracle for addItem/finalizePrep.
function referenceTotals(inv: Inventory) {
  return catalog.reduce(
    (sum, item) => {
      const count = inv[item.id] ?? 0;
      return {
        volumeL: sum.volumeL + count * item.volumeL,
        weightKg: sum.weightKg + count * item.weightKg,
        priceVnd: sum.priceVnd + count * item.priceVnd,
        count: sum.count + count,
      };
    },
    { volumeL: 0, weightKg: 0, priceVnd: 0, count: 0 },
  );
}

describe('packTotals', () => {
  it('empty bag has zero totals', () => {
    expect(packTotals({}, catalog)).toEqual({ volumeL: 0, weightKg: 0, priceVnd: 0, count: 0 });
  });
  it('raincoat + two waters + tool kit = 7 L, 5.2 kg, 240000 VND, four items', () => {
    // 2 + 2×1.5 + 2 = 7; .5 + 2×1.6 + 1.5 = 5.2; 60000 + 30000 + 150000.
    const totals = packTotals(Object.freeze({ ...sampleBag }), catalog);
    expect(totals.volumeL).toBe(7);
    expect(totals.weightKg).toBeCloseTo(5.2, 12);
    expect(totals.priceVnd).toBe(240_000);
    expect(totals.count).toBe(4);
  });
});

describe('addItem', () => {
  it('adds exactly one and does not mutate the inventory or catalog', () => {
    const inv = Object.freeze({ water: 1, camera: 1 });
    const frozenCatalog = Object.freeze(catalog.map((item) => Object.freeze({ ...item })));
    const before = frozenCatalog.map((item) => ({ ...item }));
    expect(addItem(inv, 'water', frozenCatalog, Object.freeze({ ...limits }))).toEqual({
      ok: true,
      inventory: { water: 2, camera: 1 },
    });
    expect(inv).toEqual({ water: 1, camera: 1 });
    expect(frozenCatalog).toEqual(before);
  });
  it('rejects the second raincoat at maxCount', () => {
    expect(addItem(Object.freeze({ raincoat: 1 }), 'raincoat', catalog, limits)).toEqual({
      ok: false,
      reason: 'maxCount',
    });
  });
  it('rejects volume even when weight fits', () => {
    expect(addItem({}, 'raincoat', catalog, { volumeL: 1.99, weightKg: 15 })).toEqual({
      ok: false,
      reason: 'overVolume',
    });
  });
  it('rejects weight even when volume fits', () => {
    expect(addItem({}, 'water', catalog, { volumeL: 40, weightKg: 1.59 })).toEqual({
      ok: false,
      reason: 'overWeight',
    });
  });
  it('accepts equality at both volume and weight limits', () => {
    expect(addItem({}, 'water', catalog, { volumeL: 1.5, weightKg: 1.6 })).toEqual({
      ok: true,
      inventory: { water: 1 },
    });
  });
  it('rejects an item absent from the catalog', () => {
    expect(
      addItem(
        {},
        'water',
        catalog.filter((item) => item.id !== 'water'),
        limits,
      ),
    ).toEqual({ ok: false, reason: 'unknownItem' });
  });
  it('never exceeds limits or maxCount during generated sequences', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...catalog.map((item) => item.id)), {
          minLength: 1,
          maxLength: 100,
        }),
        fc.integer({ min: 0, max: 400 }),
        fc.integer({ min: 0, max: 150 }),
        (ids, volumeTenths, weightTenths) => {
          const cap = { volumeL: volumeTenths / 10, weightKg: weightTenths / 10 };
          let inv: Inventory = {};
          for (const id of ids) {
            const before = { ...inv };
            const result = addItem(Object.freeze(inv), id, catalog, cap);
            expect(inv).toEqual(before);
            const item = catalog.find((entry) => entry.id === id);
            if (item === undefined) throw new Error('Missing catalog fixture');
            const candidate = { ...inv, [id]: (inv[id] ?? 0) + 1 };
            const totals = referenceTotals(candidate);
            // The contract does not prioritize simultaneous rejection reasons.
            const reasons: string[] = [];
            if ((inv[id] ?? 0) >= item.maxCount) reasons.push('maxCount');
            if (totals.volumeL > cap.volumeL) reasons.push('overVolume');
            if (totals.weightKg > cap.weightKg) reasons.push('overWeight');
            if (reasons.length > 0) {
              expect(result.ok).toBe(false);
              if (result.ok) throw new Error('Expected an overflowing item to be rejected');
              expect(reasons).toContain(result.reason);
              expect(result).toEqual({ ok: false, reason: result.reason });
            } else {
              expect(result).toEqual({ ok: true, inventory: candidate });
              if (!result.ok) throw new Error('Expected a fitting item to be accepted');
              inv = result.inventory;
            }
            const actual = referenceTotals(inv);
            expect(actual.volumeL).toBeLessThanOrEqual(cap.volumeL);
            expect(actual.weightKg).toBeLessThanOrEqual(cap.weightKg);
            for (const entry of catalog)
              expect(inv[entry.id] ?? 0).toBeLessThanOrEqual(entry.maxCount);
          }
        },
      ),
      { seed: 20261111, numRuns: 150 },
    );
  });
});

describe('removeItem', () => {
  it('subtracts one without changing the input or other keys', () => {
    const inv = Object.freeze({ water: 2, camera: 1 });
    expect(removeItem(inv, 'water')).toEqual({ water: 1, camera: 1 });
    expect(inv).toEqual({ water: 2, camera: 1 });
  });
  it('deletes the key at zero', () => {
    const after = removeItem(Object.freeze({ water: 1, camera: 1 }), 'water');
    expect(after).toEqual({ camera: 1 });
    expect(Object.hasOwn(after, 'water')).toBe(false);
  });
  it('returns the original inventory when the item is missing', () => {
    const inv = Object.freeze({ camera: 1 });
    expect(removeItem(inv, 'water')).toBe(inv);
  });
});

describe('rentalCondition', () => {
  it('pins seed 1 to tyre 75, brake 79, chain 94, oil 86 using reference nextRandom', () => {
    // s0 = (1 ^ 0x9e3779b9) >>> 0 = 2654435768.
    // Sequential values: .18967728852294385, .31778763560578227,
    // .7830808095168322, .5346624867524952; floor(31×v) = 5, 9, 24, 16.
    const actual = rentalCondition(1);
    expect(actual).toEqual({ tyre: 75, brake: 79, chain: 94, oil: 86 });
    expect(actual).toEqual(referenceRental(1));
  });
  it('is deterministic and changes at least one part between seeds 1 and 2', () => {
    const first = rentalCondition(1);
    expect(rentalCondition(1)).toEqual(first);
    const second = rentalCondition(2);
    expect(second).toEqual({ tyre: 86, brake: 88, chain: 95, oil: 97 });
    expect(parts.some((part) => first[part] !== second[part])).toBe(true);
  });
  it('always returns integer conditions in [70,100] and follows the reference stream', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), (seed) => {
        const actual = rentalCondition(seed);
        expect(actual).toEqual(referenceRental(seed));
        for (const part of parts) {
          expect(Number.isInteger(actual[part])).toBe(true);
          expect(actual[part]).toBeGreaterThanOrEqual(70);
          expect(actual[part]).toBeLessThanOrEqual(100);
        }
      }),
      { seed: 101, numRuns: 100 },
    );
  });
});

describe('maintenanceCost', () => {
  it('costs zero for no parts', () => expect(maintenanceCost([], prices)).toBe(0));
  it('deduplicates parts: tyre + oil = 180000', () => {
    const selected: PartId[] = ['tyre', 'oil', 'tyre', 'oil'];
    Object.freeze(selected);
    expect(maintenanceCost(selected, Object.freeze({ ...prices }))).toBe(180_000);
    expect(selected).toEqual(['tyre', 'oil', 'tyre', 'oil']);
  });
  it('all four parts cost 310000', () => expect(maintenanceCost(parts, prices)).toBe(310_000));
});

describe('effectiveDifficulty', () => {
  it.each([
    [wave, 1.25, 1.5],
    [exciter, 1.5625, 1.5],
    [xr150, 1.6875, 1.05],
  ] satisfies [BikeOption, number, number][])(
    'multiplies fuel and wear for $id, preserves other fields and inputs',
    (bike, fuelMul, wearMul) => {
      const difficulty = Object.freeze({ ...real });
      const beforeBike = { ...bike, params: { ...bike.params } };
      const result = effectiveDifficulty(
        difficulty,
        Object.freeze({ ...bike, params: Object.freeze({ ...bike.params }) }),
      );
      expect(result.fuelMul).toBeCloseTo(fuelMul, 12);
      expect(result.wearMul).toBeCloseTo(wearMul, 12);
      expect(result).toEqual({ ...real, fuelMul: result.fuelMul, wearMul: result.wearMul });
      expect(result).not.toBe(difficulty);
      expect(difficulty).toEqual(real);
      expect(bike).toEqual(beforeBike);
    },
  );
});

describe('finalizePrep', () => {
  it('phuot + Wave + empty bag leaves 1700000 with the seeded rental condition', () => {
    const result = finalizePrep(prep());
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`Unexpected prep error: ${result.reason}`);
    expect(result.state).toEqual({
      ...createInitialState(phuot, 1, 6),
      moneyVnd: 1_700_000,
      bike: rentalCondition(1),
    });
    expect(result.inventory).toEqual({});
    expect(result.loadKg).toBe(0);
    expect(result.difficulty).toEqual(phuot);
    expect(result.params).toEqual(wave.params);
  });
  it('maintains tyre and oil to 100 and subtracts another 180000 once', () => {
    const result = finalizePrep(prep({ maintain: ['tyre', 'oil', 'tyre'] }));
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`Unexpected prep error: ${result.reason}`);
    expect(result.state.bike).toEqual({ tyre: 100, brake: 79, chain: 94, oil: 100 });
    expect(result.state.moneyVnd).toBe(1_520_000);
  });
  it('rejects real + XR150 + full maintenance + jacket + power bank: 1660000 > 1500000', () => {
    // 900000 + (80000+60000+70000+100000) + 250000 + 200000 = 1660000.
    expect(
      finalizePrep(
        prep({
          difficulty: real,
          bike: xr150,
          maintain: [...parts],
          inventory: { 'warm-jacket': 1, 'power-bank': 1 },
        }),
      ),
    ).toEqual({ ok: false, reason: 'insufficientFunds' });
  });
  it.each([
    [{ volumeL: 6.99, weightKg: 15 }, 'overVolume'],
    [{ volumeL: 40, weightKg: 5.19 }, 'overWeight'],
  ] satisfies [PackLimits, 'overVolume' | 'overWeight'][])(
    'rejects a bag exceeding $1',
    (cap, reason) => {
      expect(finalizePrep(prep({ inventory: sampleBag, limits: cap }))).toEqual({
        ok: false,
        reason,
      });
    },
  );
  it('rejects an inventory item absent from catalog', () => {
    expect(
      finalizePrep(
        prep({ inventory: { water: 1 }, catalog: catalog.filter((item) => item.id !== 'water') }),
      ),
    ).toEqual({ ok: false, reason: 'unknownItem' });
  });
  it('returns bag weight, effective difficulty and selected bike params without mutation', () => {
    const input = prep({ difficulty: real, bike: xr150, inventory: { ...sampleBag } });
    const before = {
      ...input,
      difficulty: { ...input.difficulty },
      bike: { ...input.bike, params: { ...input.bike.params } },
      inventory: { ...input.inventory },
      maintain: [...input.maintain],
      catalog: input.catalog.map((item) => ({ ...item })),
      limits: { ...input.limits },
      maintenancePrices: { ...input.maintenancePrices },
    };
    Object.freeze(input.inventory);
    Object.freeze(input.maintain);
    Object.freeze(input.difficulty);
    const result = finalizePrep(Object.freeze(input));
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`Unexpected prep error: ${result.reason}`);
    expect(result.loadKg).toBeCloseTo(5.2, 12);
    expect(result.inventory).toEqual(sampleBag);
    expect(result.state.moneyVnd).toBe(360_000); // 1500000 - 900000 - 240000.
    expect(result.difficulty).toEqual({ ...real, fuelMul: 1.6875, wearMul: real.wearMul * 0.7 });
    expect(result.params).toEqual(xr150.params);
    expect(input).toEqual(before);
  });
  it('accepts an exact budget and exact bag limits', () => {
    const result = finalizePrep(
      prep({
        difficulty: { ...phuot, startMoneyVnd: 360_000 },
        inventory: { raincoat: 1 },
        limits: { volumeL: 2, weightKg: 0.5 },
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`Unexpected prep error: ${result.reason}`);
    expect(result.state.moneyVnd).toBe(0);
    expect(result.loadKg).toBe(0.5);
  });
  it('generated budgets leave nonnegative money equal to start minus independently summed spend', () => {
    const inventoryArb = fc
      .tuple(...catalog.map((item) => fc.integer({ min: 0, max: item.maxCount })))
      .map((counts) => {
        const inv: Inventory = {};
        for (const [index, item] of catalog.entries()) {
          const count = counts[index];
          if (count === undefined) throw new Error('Missing generated count');
          if (count > 0) inv[item.id] = count;
        }
        return inv;
      });
    fc.assert(
      fc.property(
        inventoryArb,
        fc.constantFrom(wave, exciter, xr150),
        fc.array(fc.constantFrom(...parts), { maxLength: 12 }),
        fc.integer({ min: 0, max: 0xffffffff }),
        (inventory, bike, maintain, seed) => {
          const totals = referenceTotals(inventory);
          const spent =
            bike.rentalVnd +
            [...new Set(maintain)].reduce((sum, part) => sum + prices[part], 0) +
            totals.priceVnd;
          // Every sample exercises a successful zero/positive balance and the adjacent failure.
          // A larger cap isolates the budget property from bag rejection.
          for (const remainder of [0, 123_456]) {
            const result = finalizePrep(
              prep({
                inventory,
                bike,
                maintain,
                seed,
                difficulty: { ...phuot, startMoneyVnd: spent + remainder },
                limits: { volumeL: 100, weightKg: 100 },
              }),
            );
            expect(result.ok).toBe(true);
            if (!result.ok) throw new Error(`Unexpected prep error: ${result.reason}`);
            expect(result.state.moneyVnd).toBeGreaterThanOrEqual(0);
            expect(result.state.moneyVnd).toBe(spent + remainder - spent);
            expect(result.loadKg).toBeCloseTo(totals.weightKg, 12);
          }
          expect(
            finalizePrep(
              prep({
                inventory,
                bike,
                maintain,
                seed,
                difficulty: { ...phuot, startMoneyVnd: spent - 1 },
                limits: { volumeL: 100, weightKg: 100 },
              }),
            ),
          ).toEqual({ ok: false, reason: 'insufficientFunds' });
        },
      ),
      { seed: 20261111, numRuns: 100 },
    );
  });
});

describe('useItem', () => {
  it.each([
    ['water', 20, 30, 40, 20, 30, 80],
    ['water', 20, 30, 90, 20, 30, 100],
    ['dry-food', 20, 30, 40, 25, 55, 40],
    ['dry-food', 98, 90, 40, 100, 100, 40],
    ['first-aid', 20, 30, 40, 35, 30, 40],
    ['first-aid', 90, 30, 40, 100, 30, 40],
  ] satisfies [ItemId, number, number, number, number, number, number][])(
    '%s applies ordinary food bonuses and caps at 100',
    (id, stamina, satiety, hydration, nextStamina, nextSatiety, nextHydration) => {
      const before = freezeState(state({ stamina, satiety, hydration }));
      const snapshot = { ...before, bike: { ...before.bike }, faults: [...before.faults] };
      const inv = Object.freeze({ [id]: 2, camera: 1 });
      const result = useItem(before, inv, id);
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(`Unexpected item error: ${result.reason}`);
      expect(result.state).toEqual({
        ...before,
        stamina: nextStamina,
        satiety: nextSatiety,
        hydration: nextHydration,
      });
      const food = {
        stamina: id === 'dry-food' ? 5 : id === 'first-aid' ? 15 : 0,
        satiety: id === 'dry-food' ? 25 : 0,
        hydration: id === 'water' ? 40 : 0,
        specialty: false,
      };
      expect(result.state).toEqual(eat(before, food));
      expect(result.inventory).toEqual({ [id]: 1, camera: 1 });
      expect(before).toEqual(snapshot);
      expect(inv).toEqual({ [id]: 2, camera: 1 });
    },
  );
  it.each([
    [1, 2],
    [3.5, 4],
  ])('fuel can adds 1 L and caps: %s -> %s', (fuelL, expected) => {
    const before = freezeState(state({ fuelL }));
    const result = useItem(before, Object.freeze({ 'fuel-can': 2, camera: 1 }), 'fuel-can');
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`Unexpected item error: ${result.reason}`);
    expect(result.state).toEqual({ ...before, fuelL: expected });
    expect(result.inventory).toEqual({ 'fuel-can': 1, camera: 1 });
  });
  it('full tank rejects the can without consuming it', () => {
    const before = freezeState(state({ fuelL: SIM_CONSTANTS.tankL }));
    const inv = Object.freeze({ 'fuel-can': 1 });
    expect(useItem(before, inv, 'fuel-can')).toEqual({ ok: false, reason: 'tankFull' });
    expect(inv).toEqual({ 'fuel-can': 1 });
    expect(before.fuelL).toBe(4);
  });
  it.each([
    ['patch-kit', ['flatTyre', 'overheat'], 'flatTyre', 'tyre', 20, 50],
    ['patch-kit', ['flatTyre'], 'flatTyre', 'tyre', 80, 80],
    ['tool-kit', ['brakeFade', 'brokenChain', 'overheat'], 'brokenChain', 'chain', 20, 50],
    ['tool-kit', ['brakeFade', 'overheat'], 'brakeFade', 'brake', 20, 50],
  ] satisfies [ItemId, FaultId[], FaultId, PartId, number, number][])(
    '%s repairs %s with the kit floor and chain priority',
    (id, faults, fault, part, condition, repairedCondition) => {
      const before = freezeState(
        state({
          faults: [...faults],
          bike: { tyre: 75, brake: 79, chain: 94, oil: 86, [part]: condition },
        }),
      );
      const snapshot = { ...before, bike: { ...before.bike }, faults: [...before.faults] };
      const inv = Object.freeze({ [id]: 2, camera: 1 });
      const result = useItem(before, inv, id);
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(`Unexpected item error: ${result.reason}`);
      expect(result.state).toEqual({
        ...before,
        faults: faults.filter((entry) => entry !== fault),
        bike: { ...before.bike, [part]: repairedCondition },
      });
      const repaired = repairWithKit(before, fault);
      if (!repaired.ok) throw new Error(`Invalid repair fixture: ${repaired.reason}`);
      expect(result.state).toEqual(repaired.state);
      expect(result.inventory).toEqual({ [id]: 1, camera: 1 });
      expect(before).toEqual(snapshot);
      expect(inv).toEqual({ [id]: 2, camera: 1 });
    },
  );
  it.each(['patch-kit', 'tool-kit'] satisfies ItemId[])(
    '%s rejects unrelated faults without consuming',
    (id) => {
      const before = freezeState(state({ faults: ['overheat'] }));
      const inv = Object.freeze({ [id]: 1 });
      expect(useItem(before, inv, id)).toEqual({ ok: false, reason: 'notFaulted' });
      expect(inv).toEqual({ [id]: 1 });
      expect(before.faults).toEqual(['overheat']);
    },
  );
  it.each(['patch-kit', 'tool-kit'] satisfies ItemId[])(
    '%s rejects a healthy bike without consuming',
    (id) => {
      const before = freezeState(state());
      const inv = Object.freeze({ [id]: 1 });
      expect(useItem(before, inv, id)).toEqual({ ok: false, reason: 'notFaulted' });
      expect(inv).toEqual({ [id]: 1 });
      expect(before.faults).toEqual([]);
    },
  );
  it.each(['raincoat', 'warm-jacket', 'power-bank', 'camera'] satisfies ItemId[])(
    '%s is passive and cannot be consumed',
    (id) => {
      const before = freezeState(state());
      const inv = Object.freeze({ [id]: 1 });
      expect(useItem(before, inv, id)).toEqual({ ok: false, reason: 'notUsable' });
      expect(inv).toEqual({ [id]: 1 });
    },
  );
  it.each(catalog.map((item) => item.id))('%s absent from bag returns notInBag', (id) => {
    expect(useItem(freezeState(state()), Object.freeze({}), id)).toEqual({
      ok: false,
      reason: 'notInBag',
    });
  });
  it.each(catalog.filter((item) => item.consumable).map((item) => item.id))(
    '%s deletes its final key and preserves other items',
    (id) => {
      const before = freezeState(
        state({ hydration: 20, fuelL: 2, faults: ['flatTyre', 'brokenChain', 'brakeFade'] }),
      );
      const inv = Object.freeze({ [id]: 1, camera: 1 });
      const result = useItem(before, inv, id);
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(`Unexpected item error: ${result.reason}`);
      expect(result.inventory).toEqual({ camera: 1 });
      expect(Object.hasOwn(result.inventory, id)).toBe(false);
      expect(inv).toEqual({ [id]: 1, camera: 1 });
    },
  );
});

describe('hasItem', () => {
  it.each([
    [{}, false],
    [{ raincoat: 0 }, false],
    [{ raincoat: 1 }, true],
  ] satisfies [Inventory, boolean][])('checks a positive count: %j -> %s', (inv, expected) => {
    expect(hasItem(Object.freeze(inv), 'raincoat')).toBe(expected);
  });
});
