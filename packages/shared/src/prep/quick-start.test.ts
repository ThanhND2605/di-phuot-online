import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseDifficultyParams } from '../sim/types.ts';
import type { DifficultyId, DifficultyParams } from '../sim/types.ts';
import { maintenanceCost, packTotals } from './logic.ts';
import { parsePrepChoice, quickStart } from './quick-start.ts';
import type { PrepChoice, QuickStartInput } from './quick-start.ts';
import type { BikeOption, ItemDef } from './types.ts';

// Node provides structuredClone; shared's ES2022 lib omits its global type.
const { structuredClone } = globalThis as typeof globalThis & {
  structuredClone: <T>(value: T) => T;
};

const difficulty = (id: DifficultyId, startMoneyVnd: number): DifficultyParams =>
  parseDifficultyParams({
    id,
    fuelMul: 1,
    staminaMul: 1,
    hungerMul: 1,
    wearMul: 1,
    failureMul: 1,
    fuelCanRunOut: true,
    failuresEnabled: true,
    fastTravel: true,
    startMoneyVnd,
  });
const params: BikeOption['params'] = {
  maxSpeedMps: 16.7,
  accelMps2: 1.5,
  brakeDecelMps2: 5,
  dragDecelMps2: 0.4,
  gradeSpeedFactor: 3,
  steerRateMps: 2.5,
  maxLeanRad: 0.5,
  leanRatePerS: 4,
};
const bikes: BikeOption[] = [
  { id: 'wave', rentalVnd: 300_000, params, fuelMul: 1, wearMul: 1 },
  { id: 'exciter', rentalVnd: 500_000, params, fuelMul: 1.25, wearMul: 1 },
  { id: 'xr150', rentalVnd: 900_000, params, fuelMul: 1.35, wearMul: 0.7 },
];
const item = (
  id: ItemDef['id'],
  priceVnd: number,
  volumeL: number,
  weightKg: number,
  maxCount: number,
): ItemDef => ({ id, priceVnd, volumeL, weightKg, maxCount, consumable: true });
const catalog = [
  item('water', 15_000, 1.5, 1.6, 4),
  item('dry-food', 30_000, 1, 0.4, 5),
  item('raincoat', 60_000, 2, 0.5, 1),
  item('warm-jacket', 250_000, 6, 1.2, 1),
  item('tool-kit', 150_000, 2, 1.5, 2),
];
const limits = { volumeL: 40, weightKg: 15 };
const maintenancePrices = { tyre: 100_000, brake: 80_000, chain: 60_000, oil: 90_000 };
const preset: PrepChoice = {
  difficultyId: 'relaxed',
  bikeId: 'wave',
  inventory: { water: 2, 'dry-food': 2, raincoat: 1 },
  maintain: [],
};
const base: QuickStartInput = {
  last: null,
  preset,
  seed: 7,
  startWeekday: 6,
  difficulties: {
    relaxed: difficulty('relaxed', 3_000_000),
    phuot: difficulty('phuot', 2_000_000),
    real: difficulty('real', 1_500_000),
  },
  bikes,
  catalog,
  limits,
  maintenancePrices,
};
const last: PrepChoice = {
  difficultyId: 'phuot',
  bikeId: 'exciter',
  inventory: { water: 3, 'warm-jacket': 1 },
  maintain: ['brake', 'oil'],
};

describe('quickStart', () => {
  it('uses the preset for someone who has never played and charges for it', () => {
    const { choice, result } = quickStart(base);
    expect(choice).toEqual(preset);
    // 3.000.000 - xe 300.000 - nước 30.000 - lương khô 60.000 - áo mưa 60.000.
    expect(result.state.moneyVnd).toBe(2_550_000);
    expect(result.inventory).toEqual({ water: 2, 'dry-food': 2, raincoat: 1 });
    expect(result.difficulty.id).toBe('relaxed');
  });

  it('repeats the last choice, maintenance included', () => {
    const { choice, result } = quickStart({ ...base, last });
    expect(choice).toEqual(last);
    // 2.000.000 - 500.000 - 45.000 - 250.000 - 80.000 - 90.000.
    expect(result.state.moneyVnd).toBe(1_035_000);
    expect(result.state.bike.brake).toBe(100);
    expect(result.state.bike.oil).toBe(100);
    expect(result.difficulty.id).toBe('phuot');
    // Hệ số tốn xăng của Exciter phải theo vào chuyến đi.
    expect(result.difficulty.fuelMul).toBeCloseTo(1.25, 6);
  });

  it('drops items the game no longer sells and trims counts above the limit', () => {
    const { choice, result } = quickStart({
      ...base,
      last: { ...last, inventory: { water: 9, camera: 1, raincoat: 1 }, maintain: [] },
    });
    expect(choice.inventory).toEqual({ water: 4, raincoat: 1 });
    expect(result.inventory).toEqual({ water: 4, raincoat: 1 });
    expect(choice.bikeId).toBe('exciter');
  });

  it('keeps the bike and difficulty but repacks when the last bag costs too much', () => {
    const { choice, result } = quickStart({
      ...base,
      last: {
        difficultyId: 'real',
        bikeId: 'xr150',
        inventory: { 'tool-kit': 2, 'warm-jacket': 1 },
        maintain: ['tyre'],
      },
    });
    // 900.000 + 300.000 + 250.000 + 100.000 vượt 1.500.000 của độ khó Thật.
    expect(choice).toEqual({
      difficultyId: 'real',
      bikeId: 'xr150',
      inventory: preset.inventory,
      maintain: [],
    });
    expect(result.state.moneyVnd).toBe(450_000);
  });

  it('repacks when the last bag no longer fits', () => {
    const { choice } = quickStart({
      ...base,
      limits: { volumeL: 8, weightKg: 15 },
      last: { ...last, inventory: { 'warm-jacket': 1, 'tool-kit': 2 } },
    });
    expect(choice.inventory).toEqual(preset.inventory);
    expect(choice.difficultyId).toBe('phuot');
    expect(choice.bikeId).toBe('exciter');
  });

  it('falls back to the whole preset when the last bike is gone or out of budget', () => {
    const gone = quickStart({ ...base, bikes: bikes.slice(0, 1), last });
    expect(gone.choice).toEqual(preset);
    const poor = quickStart({
      ...base,
      difficulties: { ...base.difficulties, real: difficulty('real', 800_000) },
      last: { ...last, difficultyId: 'real', bikeId: 'xr150' },
    });
    expect(poor.choice).toEqual(preset);
  });

  it('throws when even the preset cannot start, instead of starting a broken trip', () => {
    expect(() => quickStart({ ...base, bikes: [] })).toThrow(RangeError);
    expect(() => quickStart({ ...base, limits: { volumeL: 1, weightKg: 1 } })).toThrow(RangeError);
  });

  it('does not change what it was given', () => {
    const input = structuredClone({ last, preset });
    const { choice } = quickStart({ ...base, ...input });
    choice.inventory.water = 99;
    choice.maintain.push('tyre');
    expect(input).toEqual({ last, preset });
    const first = quickStart({ ...base, preset: input.preset }).choice;
    first.inventory.water = 99;
    expect(input.preset).toEqual(preset);
  });

  it('always starts a trip the player can pay for and carry', () => {
    const count = fc.integer({ min: 1, max: 12 });
    const choice = fc.record({
      difficultyId: fc.constantFrom<DifficultyId>('relaxed', 'phuot', 'real'),
      bikeId: fc.constantFrom<BikeOption['id']>('wave', 'exciter', 'xr150'),
      inventory: fc.record(
        {
          water: count,
          'dry-food': count,
          raincoat: count,
          'warm-jacket': count,
          'tool-kit': count,
          camera: count,
        },
        { requiredKeys: [] },
      ),
      maintain: fc.uniqueArray(fc.constantFrom('tyre' as const, 'brake', 'chain', 'oil')),
    });
    fc.assert(
      fc.property(choice, fc.integer({ min: 0, max: 0xffffffff }), (previous, seed) => {
        const { choice: used, result } = quickStart({ ...base, last: previous, seed });
        const totals = packTotals(used.inventory, catalog);
        const bike = bikes.find((entry) => entry.id === used.bikeId);
        if (!bike) throw new Error('unknown bike');
        expect(totals.volumeL).toBeLessThanOrEqual(limits.volumeL);
        expect(totals.weightKg).toBeLessThanOrEqual(limits.weightKg);
        for (const [id, n] of Object.entries(used.inventory))
          expect(n).toBeLessThanOrEqual(catalog.find((entry) => entry.id === id)?.maxCount ?? 0);
        expect(result.state.moneyVnd).toBeGreaterThanOrEqual(0);
        expect(result.state.moneyVnd).toBe(
          base.difficulties[used.difficultyId].startMoneyVnd -
            bike.rentalVnd -
            totals.priceVnd -
            maintenanceCost(used.maintain, maintenancePrices),
        );
      }),
    );
  });
});

describe('parsePrepChoice', () => {
  it('reads back what was stored', () => {
    expect(parsePrepChoice(JSON.parse(JSON.stringify(last)))).toEqual(last);
    expect(parsePrepChoice({ ...last, inventory: {}, maintain: [] })).toEqual({
      ...last,
      inventory: {},
      maintain: [],
    });
  });

  it.each([
    ['null', null],
    ['text', 'phuot'],
    ['an empty object', {}],
    ['an unknown difficulty', { ...last, difficultyId: 'hard' }],
    ['an unknown bike', { ...last, bikeId: 'tank' }],
    ['an unknown item', { ...last, inventory: { rocket: 1 } }],
    ['a negative count', { ...last, inventory: { water: -1 } }],
    ['a fractional count', { ...last, inventory: { water: 1.5 } }],
    ['an endless count', { ...last, inventory: { water: Infinity } }],
    ['an unknown part', { ...last, maintain: ['wing'] }],
    ['a repeated part', { ...last, maintain: ['oil', 'oil'] }],
    ['a missing bag', { difficultyId: 'phuot', bikeId: 'wave', maintain: [] }],
  ])('refuses %s', (_name, raw) => {
    expect(parsePrepChoice(raw)).toBeNull();
  });
});
