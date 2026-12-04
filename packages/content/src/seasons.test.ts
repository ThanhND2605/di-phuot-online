import { SEASON_IDS, SeasonParamsSchema, type SeasonId, type SeasonParams } from '@phuot/shared';
import { describe, expect, it } from 'vitest';

import { seasons, seasonById } from './index.ts';

// Chép độc lập từ hợp đồng T21; màu cụ thể dành cho S6 nên chỉ kiểm tra schema.
const expectedRows = [
  {
    id: 'hoa-dao',
    months: [1, 2, 3],
    rainChance: 0.15,
    fogMul: 1.3,
    coldStaminaMul: 1.15,
    lodgingPriceMul: 1.3,
    mealPriceMul: 1.1,
  },
  {
    id: 'nuoc-do',
    months: [4, 5, 6],
    rainChance: 0.35,
    fogMul: 1,
    coldStaminaMul: 1,
    lodgingPriceMul: 1,
    mealPriceMul: 1,
  },
  {
    id: 'he-lua-xanh',
    months: [7, 8],
    rainChance: 0.5,
    fogMul: 1,
    coldStaminaMul: 1,
    lodgingPriceMul: 1,
    mealPriceMul: 1,
  },
  {
    id: 'lua-chin',
    months: [9],
    rainChance: 0.25,
    fogMul: 1,
    coldStaminaMul: 1,
    lodgingPriceMul: 1,
    mealPriceMul: 1,
  },
  {
    id: 'tam-giac-mach',
    months: [10, 11],
    rainChance: 0.15,
    fogMul: 1,
    coldStaminaMul: 1,
    lodgingPriceMul: 1.4,
    mealPriceMul: 1.2,
  },
  {
    id: 'hoa-cai',
    months: [12],
    rainChance: 0.1,
    fogMul: 1.3,
    coldStaminaMul: 1.2,
    lodgingPriceMul: 1.2,
    mealPriceMul: 1,
  },
] as const;

function requiredSeason(id: SeasonId): SeasonParams {
  const season = seasons.find((candidate) => candidate.id === id);
  if (season === undefined) throw new Error(`Missing season: ${id}`);
  return season;
}

describe('seasons content acceptance', () => {
  it('exports exactly six seasons in SEASON_IDS order', () => {
    expect(seasons).toHaveLength(6);
    expect(seasons.map((season) => season.id)).toEqual(SEASON_IDS);
  });

  it.each(expectedRows)('matches every documented number and month for $id', (expected) => {
    expect(requiredSeason(expected.id)).toMatchObject(expected);
  });

  it.each(SEASON_IDS)('validates all fields including palette colors for %s', (id) => {
    const season = requiredSeason(id);
    expect(SeasonParamsSchema.parse(season)).toEqual(season);
  });

  it('provides blossom color for hoa-dao', () => {
    const blossom = requiredSeason('hoa-dao').palette.blossom;
    if (blossom === undefined) throw new Error('Missing hoa-dao blossom color');
    expect(blossom).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it.each(SEASON_IDS)('enables terraceWater only for nuoc-do: %s', (id) => {
    expect(requiredSeason(id).terraceWater).toBe(id === 'nuoc-do');
  });

  it.each(['tam-giac-mach', 'hoa-cai'] as const)('provides flowerField for %s', (id) => {
    const season = requiredSeason(id);
    const flowerField = season.flowerField;
    if (flowerField === undefined) throw new Error(`Missing flowerField: ${id}`);
    expect(flowerField.colors.length).toBeGreaterThanOrEqual(1);
    expect(flowerField.colors.length).toBeLessThanOrEqual(3);
    for (const color of flowerField.colors) expect(color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(flowerField.coverage).toBeGreaterThan(0);
    expect(flowerField.coverage).toBeLessThanOrEqual(1);
  });

  it.each(['nuoc-do', 'he-lua-xanh', 'lua-chin'] as const)('has no flowerField for %s', (id) => {
    expect(requiredSeason(id).flowerField).toBeUndefined();
  });

  it.each(SEASON_IDS)('seasonById returns the original object for %s', (id) => {
    // Gọi lookup trước để stub ném lỗi rõ ràng ngay cả khi mảng chưa có dữ liệu.
    const found = seasonById(id);
    expect(found).toBe(requiredSeason(id));
  });
});
