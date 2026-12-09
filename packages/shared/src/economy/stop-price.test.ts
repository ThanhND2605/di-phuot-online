import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import {
  PRICE_STEP_VND,
  priceRangeVndSchema,
  rollPriceVnd,
  type PriceRangeVnd,
  type StopPriceKey,
} from './stop-price.ts';

const validRange = fc
  .tuple(fc.integer({ min: 1, max: 1_000_000 }), fc.integer({ min: 0, max: 1_000 }))
  .map(([a, b]): PriceRangeVnd => [5_000 * a, 5_000 * (a + b)]);
const validKey = fc.record({
  seed: fc.maxSafeInteger(),
  stopId: fc.string({ minLength: 1 }),
  day: fc.integer({ min: 0, max: 3650 }),
  itemId: fc.string({ minLength: 1 }),
});
const range: PriceRangeVnd = [40_000, 60_000];
const key: StopPriceKey = { seed: 7, stopId: 'poi-a', day: 0, itemId: 'com-pho' };

describe('rollPriceVnd (T27)', () => {
  it('property: giá mặc định là số nguyên trên lưới 5.000đ trong khoảng đóng', () => {
    fc.assert(
      fc.property(validRange, validKey, (bounds, priceKey) => {
        const price = rollPriceVnd(bounds, priceKey);
        expect(PRICE_STEP_VND).toBe(5_000);
        expect(Number.isInteger(price)).toBe(true);
        expect(price % 5_000).toBe(0);
        expect(price).toBeGreaterThanOrEqual(bounds[0]);
        expect(price).toBeLessThanOrEqual(bounds[1]);
      }),
    );
  });

  it('property: cùng key luôn cùng giá, không đọc random hoặc đồng hồ', () => {
    const random = vi.spyOn(Math, 'random');
    const now = vi.spyOn(Date, 'now');
    try {
      fc.assert(
        fc.property(validRange, validKey, (bounds, priceKey) => {
          // Tại sao: chỉ đo lời gọi của API, tránh tính cả nguồn entropy của bộ sinh property.
          random.mockClear();
          now.mockClear();
          const first = rollPriceVnd(bounds, priceKey);
          expect(rollPriceVnd(bounds, priceKey)).toBe(first);
          expect(random).not.toHaveBeenCalled();
          expect(now).not.toHaveBeenCalled();
        }),
      );
    } finally {
      random.mockRestore();
      now.mockRestore();
    }
  });

  it('property: khoảng một giá luôn trả đúng đầu mút', () => {
    fc.assert(
      fc.property(validRange, validKey, ([min], priceKey) => {
        expect(rollPriceVnd([min, min], priceKey)).toBe(min);
      }),
    );
  });

  it.each([-Number.MAX_SAFE_INTEGER, -7, -1, 0, Number.MAX_SAFE_INTEGER])(
    'chấp nhận seed safe integer kể cả âm: %s',
    (seed) => {
      expect(rollPriceVnd([50_000, 50_000], { ...key, seed })).toBe(50_000);
    },
  );

  it.each(['day', 'stopId', 'itemId', 'seed'] as const)('hash có dùng thành phần %s', (field) => {
    const count = field === 'day' ? 30 : 20;
    const prices = Array.from({ length: count }, (_, index) =>
      rollPriceVnd(range, {
        ...key,
        [field]: field === 'day' || field === 'seed' ? index : `${field}-${index}`,
      }),
    );
    // Tại sao: không ép hai key riêng lẻ phải khác giá vì hash có thể va chạm hợp lệ.
    expect(new Set(prices).size).toBeGreaterThanOrEqual(3);
  });

  it('phân bố 1.000 key đạt ít nhất 100 mẫu cho mỗi giá có thể sinh', () => {
    const counts = new Map<number, number>();
    for (let seed = 0; seed < 1_000; seed++) {
      const price = rollPriceVnd(range, { ...key, seed });
      expect([40_000, 45_000, 50_000, 55_000, 60_000]).toContain(price);
      counts.set(price, (counts.get(price) ?? 0) + 1);
    }
    // Tại sao: ngưỡng rộng quanh kỳ vọng 200 bắt được hash lệch mà không khóa thuật toán.
    for (const price of [40_000, 45_000, 50_000, 55_000, 60_000]) {
      expect(counts.get(price) ?? 0).toBeGreaterThanOrEqual(100);
    }
  });

  it.each<{ label: string; range?: PriceRangeVnd; key?: StopPriceKey; mul?: number }>([
    { label: 'min > max', range: [60_000, 40_000] },
    { label: 'min lẻ', range: [40_000.5, 60_000] },
    { label: 'max lẻ', range: [40_000, 60_000.5] },
    { label: 'min bằng 0', range: [0, 5_000] },
    { label: 'max bằng 0', range: [5_000, 0] },
    { label: 'min âm', range: [-5_000, 5_000] },
    { label: 'max âm', range: [5_000, -5_000] },
    { label: 'hai đầu không chia hết 5.000', range: [12_000, 18_000] },
    { label: 'chỉ min không chia hết 5.000', range: [12_000, 20_000] },
    { label: 'chỉ max không chia hết 5.000', range: [10_000, 18_000] },
    { label: 'min NaN', range: [NaN, 60_000] },
    { label: 'max Infinity', range: [40_000, Infinity] },
    { label: 'seed lẻ', key: { ...key, seed: 1.5 } },
    { label: 'seed không safe', key: { ...key, seed: 2 ** 53 } },
    { label: 'seed âm không safe', key: { ...key, seed: -(2 ** 53) } },
    { label: 'seed NaN', key: { ...key, seed: NaN } },
    { label: 'seed Infinity', key: { ...key, seed: Infinity } },
    { label: 'day âm', key: { ...key, day: -1 } },
    { label: 'day lẻ', key: { ...key, day: 1.5 } },
    { label: 'day NaN', key: { ...key, day: NaN } },
    { label: 'day Infinity', key: { ...key, day: Infinity } },
    { label: 'stopId rỗng', key: { ...key, stopId: '' } },
    { label: 'itemId rỗng', key: { ...key, itemId: '' } },
    { label: 'mul < 1', mul: 0.9 },
    { label: 'mul > 3', mul: 3.1 },
    { label: 'mul NaN', mul: NaN },
    { label: 'mul Infinity', mul: Infinity },
    { label: 'mul -Infinity', mul: -Infinity },
  ])('ném RangeError: $label', (invalid) => {
    expect(() => rollPriceVnd(invalid.range ?? range, invalid.key ?? key, invalid.mul)).toThrow(
      RangeError,
    );
  });
});

describe('priceRangeVndSchema', () => {
  it.each([
    [40_000, 60_000],
    [50_000, 50_000],
  ])('nhận khoảng [%s, %s]', (min, max) => {
    expect(priceRangeVndSchema.parse([min, max])).toEqual([min, max]);
  });

  it.each([
    { range: [60_000, 40_000] },
    { range: [12_000, 18_000] },
    { range: [0, 5_000] },
    { range: [40_000.5, 60_000] },
    { range: [-5_000, 5_000] },
    { range: [40_000] },
    { range: [40_000, 50_000, 60_000] },
  ])('từ chối $range', ({ range: bounds }) => {
    // Tại sao: schema báo lỗi Zod qua safeParse; RangeError thuộc hợp đồng hàm sinh giá.
    expect(priceRangeVndSchema.safeParse(bounds).success).toBe(false);
  });
});
