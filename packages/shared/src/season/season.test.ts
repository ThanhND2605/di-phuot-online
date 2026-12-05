import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import {
  SEASON_IDS,
  SeasonIdSchema,
  SeasonParamsSchema,
  parseSeasons,
  seasonForMonth,
  type SeasonId,
  type SeasonParams,
} from './season.ts';

// Kỳ vọng độc lập với hàm đang kiểm tra để tránh tự xác nhận lỗi ánh xạ tháng.
const monthCases = [
  [1, 'hoa-dao'],
  [2, 'hoa-dao'],
  [3, 'hoa-dao'],
  [4, 'nuoc-do'],
  [5, 'nuoc-do'],
  [6, 'nuoc-do'],
  [7, 'he-lua-xanh'],
  [8, 'he-lua-xanh'],
  [9, 'lua-chin'],
  [10, 'tam-giac-mach'],
  [11, 'tam-giac-mach'],
  [12, 'hoa-cai'],
] as const;

function validSeason(): SeasonParams {
  return {
    id: 'hoa-dao',
    months: [1, 2, 3],
    rainChance: 0.15,
    fogMul: 1.3,
    coldStaminaMul: 1.15,
    lodgingPriceMul: 1.3,
    mealPriceMul: 1.1,
    palette: {
      ground: '#123456',
      terraceLow: '#abcdef',
      terraceHigh: '#234567',
      treeCanopy: '#345678',
    },
    terraceWater: false,
  };
}

function validSeasons(): SeasonParams[] {
  const assignments: readonly (readonly [SeasonId, number[]])[] = [
    ['hoa-dao', [1, 2, 3]],
    ['nuoc-do', [4, 5, 6]],
    ['he-lua-xanh', [7, 8]],
    ['lua-chin', [9]],
    ['tam-giac-mach', [10, 11]],
    ['hoa-cai', [12]],
  ];
  return assignments.map(([id, months]) => ({ ...validSeason(), id, months }));
}

function changeSeason(id: SeasonId, patch: Partial<SeasonParams>): SeasonParams[] {
  return validSeasons().map((season) => (season.id === id ? { ...season, ...patch } : season));
}

describe('seasonForMonth', () => {
  it('exports the six documented IDs in order', () => {
    expect(SEASON_IDS).toEqual([
      'hoa-dao',
      'nuoc-do',
      'he-lua-xanh',
      'lua-chin',
      'tam-giac-mach',
      'hoa-cai',
    ]);
    for (const id of SEASON_IDS) expect(SeasonIdSchema.parse(id)).toBe(id);
    expect(() => SeasonIdSchema.parse('winter')).toThrow(ZodError);
  });

  it.each(monthCases)('maps month %i to %s', (month, id) => {
    expect(seasonForMonth(month)).toBe(id);
  });

  it.each([0, 13, 1.5, NaN, Infinity, -1, -Infinity])(
    'rejects invalid month %s with RangeError',
    (month) => {
      expect(() => seasonForMonth(month)).toThrow(RangeError);
    },
  );

  it('always returns a known ID for an integer month from 1 through 12', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 12 }), (month) => {
        expect(SEASON_IDS).toContain(seasonForMonth(month));
      }),
    );
  });

  it('rejects every generated integer outside 1 through 12 with RangeError', () => {
    const outsideMonth = fc.oneof(fc.integer({ max: 0 }), fc.integer({ min: 13 }));
    fc.assert(
      fc.property(outsideMonth, (month) => {
        expect(() => seasonForMonth(month)).toThrow(RangeError);
      }),
    );
  });
});

describe('SeasonParamsSchema', () => {
  it('accepts a minimal valid season without optional visual fields', () => {
    const season = validSeason();
    expect(SeasonParamsSchema.parse(season)).toEqual(season);
  });

  it.each([1, 3])('accepts %i flower colors, blossom and coverage 1', (count) => {
    const season = validSeason();
    const input = {
      ...season,
      palette: { ...season.palette, blossom: '#fedcba' },
      flowerField: { colors: Array.from({ length: count }, () => '#123456'), coverage: 1 },
    };
    expect(SeasonParamsSchema.parse(input)).toEqual(input);
  });

  it.each([
    { rainChance: 0, fogMul: 1, coldStaminaMul: 1, lodgingPriceMul: 1, mealPriceMul: 1 },
    { rainChance: 1, fogMul: 3, coldStaminaMul: 2, lodgingPriceMul: 3, mealPriceMul: 3 },
  ])('accepts inclusive numeric boundaries %j', (patch) => {
    const input = { ...validSeason(), ...patch, months: [1, 12] };
    expect(SeasonParamsSchema.parse(input)).toEqual(input);
  });

  it.each([
    ['id', 'winter'],
    ['rainChance', 1.1],
    ['rainChance', -0.1],
    ['fogMul', 0.9],
    ['fogMul', 3.1],
    ['coldStaminaMul', 0.9],
    ['coldStaminaMul', 2.1],
    ['lodgingPriceMul', 0.5],
    ['lodgingPriceMul', 3.1],
    ['mealPriceMul', 0.9],
    ['mealPriceMul', 3.5],
    ['months', []],
    ['months', [13]],
    ['months', [0]],
    ['months', [1.5]],
    ['terraceWater', 'true'],
  ])('rejects invalid %s = %j as ZodError', (field, value) => {
    expect(() => SeasonParamsSchema.parse({ ...validSeason(), [field]: value })).toThrow(ZodError);
  });

  it.each(['ground', 'terraceLow', 'terraceHigh', 'treeCanopy', 'blossom'] as const)(
    'requires six-digit hex for palette.%s',
    (field) => {
      for (const value of ['#fff', 'red']) {
        const season = validSeason();
        expect(() =>
          SeasonParamsSchema.parse({
            ...season,
            palette: { ...season.palette, [field]: value },
          }),
        ).toThrow(ZodError);
      }
    },
  );

  it.each([
    { colors: [], coverage: 0.5 },
    { colors: ['#123456', '#234567', '#345678', '#456789'], coverage: 0.5 },
    { colors: ['#fff'], coverage: 0.5 },
    { colors: ['red'], coverage: 0.5 },
    { colors: ['#123456'], coverage: 0 },
    { colors: ['#123456'], coverage: -0.1 },
    { colors: ['#123456'], coverage: 1.1 },
  ])('rejects invalid flowerField %j as ZodError', (flowerField) => {
    expect(() => SeasonParamsSchema.parse({ ...validSeason(), flowerField })).toThrow(ZodError);
  });

  it.each(['season', 'palette', 'flowerField'] as const)('rejects extra keys in %s', (level) => {
    const season = validSeason();
    const input =
      level === 'season'
        ? { ...season, extra: true }
        : level === 'palette'
          ? { ...season, palette: { ...season.palette, extra: true } }
          : { ...season, flowerField: { colors: ['#123456'], coverage: 0.5, extra: true } };
    expect(() => SeasonParamsSchema.parse(input)).toThrow(ZodError);
  });
});

describe('parseSeasons', () => {
  it('accepts six unique seasons covering all months with the documented mapping', () => {
    const input = validSeasons();
    expect(parseSeasons(input)).toEqual(input);
  });

  it.each([null, {}, [{ ...validSeason(), rainChance: 1.1 }]])(
    'reports schema failures as ZodError for %j',
    (input) => {
      expect(() => parseSeasons(input)).toThrow(ZodError);
    },
  );

  it('rejects five seasons with a clear count error', () => {
    const input = validSeasons().slice(0, 5);
    expect(() => parseSeasons(input)).toThrow(Error);
    expect(() => parseSeasons(input)).toThrow(/6|six|sáu/i);
  });

  it('rejects duplicate IDs', () => {
    const input = changeSeason('hoa-cai', { id: 'hoa-dao' });
    expect(() => parseSeasons(input)).toThrow(Error);
    expect(() => parseSeasons(input)).toThrow(/duplicate id/i);
  });

  // Lặp trong cùng mùa không gây mismatch, nên phải kiểm tra độ phủ tháng riêng.
  it('rejects a month repeated inside one season', () => {
    const input = changeSeason('hoa-dao', { months: [1, 2, 3, 3] });
    expect(() => parseSeasons(input)).toThrow(Error);
    expect(() => parseSeasons(input)).toThrow(/month/i);
  });

  it('rejects a month shared by two seasons', () => {
    const input = changeSeason('lua-chin', { months: [8, 9] });
    expect(() => parseSeasons(input)).toThrow(Error);
    expect(() => parseSeasons(input)).toThrow(/month/i);
  });

  it('rejects a missing month while all six seasons remain nonempty', () => {
    const input = changeSeason('hoa-dao', { months: [1, 2] });
    expect(() => parseSeasons(input)).toThrow(Error);
    expect(() => parseSeasons(input)).toThrow(/month/i);
  });

  it('rejects months assigned to the wrong seasons even with complete unique coverage', () => {
    // Đổi chỗ 8 và 9 để lỗi này chỉ có thể đến từ kiểm tra ánh xạ mùa.
    const input = validSeasons().map((season) => {
      if (season.id === 'lua-chin') return { ...season, months: [8] };
      if (season.id === 'he-lua-xanh') return { ...season, months: [7, 9] };
      return season;
    });
    expect(() => parseSeasons(input)).toThrow(Error);
    expect(() => parseSeasons(input)).toThrow(/mismatch/i);
  });
});
