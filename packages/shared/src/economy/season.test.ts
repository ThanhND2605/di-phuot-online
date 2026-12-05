import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { economySchema } from './schema.ts';
import { seasonalEconomy } from './season.ts';

function sampleEconomy() {
  // Dựng dữ liệu cùng giá content tại đây để shared không phụ thuộc ngược vào content.
  return economySchema.parse({
    nhoQueBoatVnd: 150_000,
    fuelPricePerL: 25_000,
    meals: [
      { id: 'com-pho', specialty: false, priceVnd: 50_000, satiety: 35, hydration: 10, stamina: 5 },
      {
        id: 'thang-co',
        specialty: true,
        priceVnd: 80_000,
        satiety: 40,
        hydration: 15,
        stamina: 10,
      },
      {
        id: 'chao-au-tau',
        specialty: true,
        priceVnd: 40_000,
        satiety: 25,
        hydration: 20,
        stamina: 10,
      },
      { id: 'tra', specialty: false, priceVnd: 15_000, satiety: 0, hydration: 35, stamina: 0 },
    ],
    lodgingPerNightVnd: 250_000,
    wakeMinuteOfDay: 360,
    repairPriceVnd: {
      flatTyre: 50_000,
      brakeFade: 120_000,
      brokenChain: 150_000,
      overheat: 100_000,
    },
    rescueFuelVnd: 200_000,
    scenicRestMinutes: 30,
  });
}

function withBasePrice(priceVnd: number) {
  const economy = sampleEconomy();
  return {
    ...economy,
    meals: economy.meals.map((meal) => ({ ...meal, priceVnd })),
    lodgingPerNightVnd: priceVnd,
  };
}

function prices(economy: ReturnType<typeof sampleEconomy>) {
  return [...economy.meals.map((meal) => meal.priceVnd), economy.lodgingPerNightVnd];
}

const multiplier = fc.double({ min: 1, max: 3, noNaN: true, noDefaultInfinity: true });

describe('seasonalEconomy (T21-S2b)', () => {
  it.each([
    { mealPriceMul: 1.1, expected: [55_000, 88_000, 44_000, 17_000] },
    { mealPriceMul: 1.2, expected: [60_000, 96_000, 48_000, 18_000] },
  ])(
    'đổi giá ăn với hệ số $mealPriceMul và làm tròn nửa nghìn lên',
    ({ mealPriceMul, expected }) => {
      const result = seasonalEconomy(sampleEconomy(), { mealPriceMul, lodgingPriceMul: 1 });
      expect(result.meals.map((meal) => meal.priceVnd)).toEqual(expected);
      expect(result.lodgingPerNightVnd).toBe(250_000);
    },
  );

  it.each([
    { lodgingPriceMul: 1.3, expected: 325_000 },
    { lodgingPriceMul: 1.4, expected: 350_000 },
    { lodgingPriceMul: 1.2, expected: 300_000 },
  ])('đổi riêng giá ngủ với hệ số $lodgingPriceMul', ({ lodgingPriceMul, expected }) => {
    const economy = sampleEconomy();
    const result = seasonalEconomy(economy, { mealPriceMul: 1, lodgingPriceMul });
    expect(result.lodgingPerNightVnd).toBe(expected);
    expect(result.meals).toEqual(economy.meals);
  });

  it('hệ số 1 trả object mới có giá trị bằng input', () => {
    const economy = sampleEconomy();
    const result = seasonalEconomy(economy, { mealPriceMul: 1, lodgingPriceMul: 1 });
    expect(result).not.toBe(economy);
    expect(result).toEqual(economy);
  });

  it('chấp nhận biên trên 3 cho cả ăn và ngủ', () => {
    const result = seasonalEconomy(sampleEconomy(), { mealPriceMul: 3, lodgingPriceMul: 3 });
    expect(prices(result)).toEqual([150_000, 240_000, 120_000, 45_000, 750_000]);
  });

  it('không sửa input và chỉ đổi giá ăn/ngủ, giữ mọi trường còn lại', () => {
    const economy = sampleEconomy();
    // Zod parse tạo clone sâu, phù hợp lib ES2022 không khai báo structuredClone.
    const before = economySchema.parse(economy);
    const result = seasonalEconomy(economy, { mealPriceMul: 1.2, lodgingPriceMul: 1.4 });
    expect(economy).toEqual(before);
    expect(result).not.toBe(economy);
    expect(result).toEqual({
      ...before,
      meals: before.meals.map((meal, index) => {
        const priceVnd = [60_000, 96_000, 48_000, 18_000][index];
        if (priceVnd === undefined) throw new Error('Thiếu giá kỳ vọng cho món ăn');
        return { ...meal, priceVnd };
      }),
      lodgingPerNightVnd: 350_000,
    });
  });

  it('kết quả vẫn parse được bằng economySchema', () => {
    const result = seasonalEconomy(sampleEconomy(), { mealPriceMul: 1.1, lodgingPriceMul: 1.3 });
    expect(economySchema.parse(result)).toEqual(result);
  });

  it.each([1, 1.1])('chặn dưới bằng giá gốc không tròn nghìn khi hệ số %s', (mul) => {
    const economy = withBasePrice(1_001);
    const result = seasonalEconomy(economy, { mealPriceMul: mul, lodgingPriceMul: mul });
    expect(prices(result)).toEqual([1_001, 1_001, 1_001, 1_001, 1_001]);
  });

  it('làm tròn xuống khi phần lẻ dưới nửa nghìn', () => {
    const result = seasonalEconomy(withBasePrice(50_400), {
      mealPriceMul: 1.1,
      lodgingPriceMul: 1.1,
    });
    expect(prices(result)).toEqual([55_000, 55_000, 55_000, 55_000, 55_000]);
  });

  for (const field of ['mealPriceMul', 'lodgingPriceMul'] as const) {
    it.each([0.9, 3.1, NaN, Infinity, -Infinity])(
      'ném RangeError cho ' + field + ' = %s',
      (mul) => {
        expect(() =>
          seasonalEconomy(sampleEconomy(), {
            mealPriceMul: 1,
            lodgingPriceMul: 1,
            [field]: mul,
          }),
        ).toThrow(RangeError);
      },
    );
  }

  it('property: giá nguyên dương không giảm với mọi hệ số hợp lệ', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_000_000_000 }),
        multiplier,
        multiplier,
        (base, mealPriceMul, lodgingPriceMul) => {
          const result = seasonalEconomy(withBasePrice(base), { mealPriceMul, lodgingPriceMul });
          for (const price of prices(result)) expect(price).toBeGreaterThanOrEqual(base);
        },
      ),
    );
  });

  it('property: giá gốc là bội nghìn thì giá mới cũng là bội nghìn', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_000_000 }),
        multiplier,
        multiplier,
        (thousands, mealPriceMul, lodgingPriceMul) => {
          const result = seasonalEconomy(withBasePrice(thousands * 1_000), {
            mealPriceMul,
            lodgingPriceMul,
          });
          for (const price of prices(result)) expect(price % 1_000).toBe(0);
        },
      ),
    );
  });

  it('property: giá ăn và ngủ đơn điệu theo hệ số', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_000_000_000 }),
        multiplier,
        multiplier,
        (base, a, b) => {
          const low = Math.min(a, b);
          const high = Math.max(a, b);
          const economy = withBasePrice(base);
          const lower = seasonalEconomy(economy, { mealPriceMul: low, lodgingPriceMul: low });
          const upper = seasonalEconomy(economy, { mealPriceMul: high, lodgingPriceMul: high });
          const upperPrices = prices(upper);
          prices(lower).forEach((price, index) => {
            const upperPrice = upperPrices[index];
            if (upperPrice === undefined)
              throw new Error('Thiếu giá tương ứng khi kiểm tra đơn điệu');
            expect(upperPrice).toBeGreaterThanOrEqual(price);
          });
        },
      ),
    );
  });
});
