import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { LODGING_ITEM_ID, rollPriceVnd, stopPrices, type PriceRangeVnd } from './stop-price.ts';

const multiplier = fc.double({ min: 1, max: 3, noNaN: true, noDefaultInfinity: true });
const validRange = fc
  .tuple(fc.integer({ min: 1, max: 1_000_000 }), fc.integer({ min: 0, max: 1_000 }))
  .map(([a, b]): PriceRangeVnd => [5_000 * a, 5_000 * (a + b)]);
const validKey = fc.record({
  seed: fc.maxSafeInteger(),
  stopId: fc.string({ minLength: 1 }),
  day: fc.integer({ min: 0, max: 3650 }),
  itemId: fc.string({ minLength: 1 }),
});
const key = { seed: 7, stopId: 'poi-a', day: 12 };
const season = { mealPriceMul: 1.1, lodgingPriceMul: 1.3 };

function sampleEconomy() {
  // Tại sao: fixture độc lập giữ shared không phụ thuộc ngược vào content.
  return {
    meals: [
      {
        id: 'com-pho',
        specialty: false,
        priceRangeVnd: [40_000, 60_000] as PriceRangeVnd,
        satiety: 35,
        hydration: 10,
        stamina: 5,
      },
      {
        id: 'thang-co',
        specialty: true,
        priceRangeVnd: [65_000, 95_000] as PriceRangeVnd,
        satiety: 40,
        hydration: 15,
        stamina: 10,
      },
      {
        id: 'chao-au-tau',
        specialty: true,
        priceRangeVnd: [30_000, 50_000] as PriceRangeVnd,
        satiety: 25,
        hydration: 20,
        stamina: 10,
      },
      {
        id: 'tra',
        specialty: false,
        priceRangeVnd: [10_000, 20_000] as PriceRangeVnd,
        satiety: 0,
        hydration: 35,
        stamina: 0,
      },
    ],
    lodgingRangeVnd: [200_000, 300_000] as PriceRangeVnd,
  };
}

function frozenEconomy() {
  const economy = sampleEconomy();
  for (const meal of economy.meals) {
    Object.freeze(meal.priceRangeVnd);
    Object.freeze(meal);
  }
  Object.freeze(economy.meals);
  Object.freeze(economy.lodgingRangeVnd);
  return Object.freeze(economy);
}

describe('hệ số mùa của giá điểm dừng (T27)', () => {
  it('property: nhân mùa sau khi sinh giá gốc rồi làm tròn tới 5.000đ', () => {
    fc.assert(
      fc.property(validRange, validKey, multiplier, (range, priceKey, mul) => {
        const base = rollPriceVnd(range, priceKey, 1);
        // Tại sao: roll trên khoảng đã nhân mùa sẽ đổi số ứng viên và có thể đổi giá gốc.
        expect(rollPriceVnd(range, priceKey, mul)).toBe(Math.round((base * mul) / 5_000) * 5_000);
      }),
    );
  });

  it('property: hệ số hợp lệ không làm giá thấp hơn giá gốc', () => {
    fc.assert(
      fc.property(validRange, validKey, multiplier, (range, priceKey, mul) => {
        expect(rollPriceVnd(range, priceKey, mul)).toBeGreaterThanOrEqual(
          rollPriceVnd(range, priceKey, 1),
        );
      }),
    );
  });

  it('property: giá theo mùa vẫn nguyên và chia hết 5.000đ', () => {
    fc.assert(
      fc.property(validRange, validKey, multiplier, (range, priceKey, mul) => {
        const price = rollPriceVnd(range, priceKey, mul);
        expect(Number.isInteger(price)).toBe(true);
        expect(price % 5_000).toBe(0);
      }),
    );
  });

  it('property: giá đơn điệu không giảm theo hệ số', () => {
    fc.assert(
      fc.property(validRange, validKey, multiplier, multiplier, (range, priceKey, a, b) => {
        expect(rollPriceVnd(range, priceKey, Math.max(a, b))).toBeGreaterThanOrEqual(
          rollPriceVnd(range, priceKey, Math.min(a, b)),
        );
      }),
    );
  });

  it('property: hệ số mặc định bằng 1', () => {
    fc.assert(
      fc.property(validRange, validKey, (range, priceKey) => {
        expect(rollPriceVnd(range, priceKey)).toBe(rollPriceVnd(range, priceKey, 1));
      }),
    );
  });

  it.each([
    { base: 50_000, mul: 1.1, expected: 55_000 },
    { base: 15_000, mul: 1.1, expected: 15_000 },
    { base: 250_000, mul: 1.3, expected: 325_000 },
    { base: 250_000, mul: 1.4, expected: 350_000 },
    { base: 250_000, mul: 1.2, expected: 300_000 },
    { base: 80_000, mul: 1.2, expected: 95_000 },
    { base: 50_000, mul: 1, expected: 50_000 },
    { base: 5_000, mul: 1.5, expected: 10_000 },
  ])('$base × $mul → $expected', ({ base, mul, expected }) => {
    // Tại sao: ca nửa bước khóa Math.round, không cho thay bằng floor hoặc làm tròn chẵn.
    expect(rollPriceVnd([base, base], { ...key, itemId: 'com-pho' }, mul)).toBe(expected);
  });

  it('stopPrices giữ thứ tự, mọi trường món và dùng đúng key/hệ số cho ăn và ngủ', () => {
    const economy = sampleEconomy();
    const result = stopPrices(economy, season, key);
    expect(LODGING_ITEM_ID).toBe('lodging');
    expect(result.meals.map((meal) => meal.id)).toEqual(economy.meals.map((meal) => meal.id));
    expect(result).toEqual({
      meals: economy.meals.map(({ priceRangeVnd, ...meal }) => ({
        ...meal,
        priceVnd: rollPriceVnd(priceRangeVnd, { ...key, itemId: meal.id }, season.mealPriceMul),
      })),
      lodgingPerNightVnd: rollPriceVnd(
        economy.lodgingRangeVnd,
        { ...key, itemId: LODGING_ITEM_ID },
        season.lodgingPriceMul,
      ),
    });
    expect(result).not.toHaveProperty('lodgingRangeVnd');
    for (const meal of result.meals) expect(meal).not.toHaveProperty('priceRangeVnd');
  });

  it('stopPrices chạy với input freeze sâu và không sửa input', () => {
    const economy = frozenEconomy();
    const before = JSON.stringify(economy);
    const frozenSeason = Object.freeze({ ...season });
    const frozenKey = Object.freeze({ ...key });
    const result = stopPrices(economy, frozenSeason, frozenKey);
    expect(JSON.stringify(economy)).toBe(before);
    expect(frozenSeason).toEqual(season);
    expect(frozenKey).toEqual(key);
    expect(result.meals).toHaveLength(4);
    expect(result.meals).not.toBe(economy.meals);
    result.meals.forEach((meal, index) => {
      const original = economy.meals[index];
      if (original === undefined) throw new Error('Thiếu món gốc để kiểm tra input');
      expect(meal).not.toBe(original);
    });
  });

  it('stopPrices hệ số 1 dùng nguyên giá gốc đã sinh', () => {
    const economy = sampleEconomy();
    const result = stopPrices(economy, { mealPriceMul: 1, lodgingPriceMul: 1 }, key);
    expect(result.meals.map((meal) => meal.priceVnd)).toEqual(
      economy.meals.map((meal) => rollPriceVnd(meal.priceRangeVnd, { ...key, itemId: meal.id })),
    );
    expect(result.lodgingPerNightVnd).toBe(
      rollPriceVnd(economy.lodgingRangeVnd, { ...key, itemId: LODGING_ITEM_ID }),
    );
  });

  it('stopPrices chấp nhận biên trên 3 cho ăn và ngủ', () => {
    const economy = sampleEconomy();
    const result = stopPrices(economy, { mealPriceMul: 3, lodgingPriceMul: 3 }, key);
    expect(result.meals.map((meal) => meal.priceVnd)).toEqual(
      economy.meals.map(
        (meal) => 3 * rollPriceVnd(meal.priceRangeVnd, { ...key, itemId: meal.id }),
      ),
    );
    expect(result.lodgingPerNightVnd).toBe(
      3 * rollPriceVnd(economy.lodgingRangeVnd, { ...key, itemId: LODGING_ITEM_ID }),
    );
  });

  it.each([
    { field: 'mealPriceMul', mul: 0.9 },
    { field: 'mealPriceMul', mul: 3.1 },
    { field: 'mealPriceMul', mul: NaN },
    { field: 'mealPriceMul', mul: Infinity },
    { field: 'mealPriceMul', mul: -Infinity },
    { field: 'lodgingPriceMul', mul: 0.9 },
    { field: 'lodgingPriceMul', mul: 3.1 },
    { field: 'lodgingPriceMul', mul: NaN },
    { field: 'lodgingPriceMul', mul: Infinity },
    { field: 'lodgingPriceMul', mul: -Infinity },
  ])('stopPrices ném RangeError khi $field = $mul', ({ field, mul }) => {
    expect(() => stopPrices(sampleEconomy(), { ...season, [field]: mul }, key)).toThrow(RangeError);
  });

  it('property: stopPrices áp dụng độc lập hai hệ số trên cùng giá gốc', () => {
    fc.assert(
      fc.property(validKey, multiplier, multiplier, (priceKey, mealPriceMul, lodgingPriceMul) => {
        const economy = sampleEconomy();
        const base = stopPrices(economy, { mealPriceMul: 1, lodgingPriceMul: 1 }, priceKey);
        const result = stopPrices(economy, { mealPriceMul, lodgingPriceMul }, priceKey);
        expect(result.meals.map((meal) => meal.priceVnd)).toEqual(
          base.meals.map((meal) => Math.round((meal.priceVnd * mealPriceMul) / 5_000) * 5_000),
        );
        expect(result.lodgingPerNightVnd).toBe(
          Math.round((base.lodgingPerNightVnd * lodgingPriceMul) / 5_000) * 5_000,
        );
      }),
    );
  });
});
