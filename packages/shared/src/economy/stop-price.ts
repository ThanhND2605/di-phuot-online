import { PRICE_STEP_VND, priceRangeVndSchema } from './schema.ts';
import { requireRange } from '../sim/validate.ts';
import type { SeasonParams } from '../season/season.ts';

export { PRICE_STEP_VND, priceRangeVndSchema } from './schema.ts';
export const LODGING_ITEM_ID = 'lodging';
export type PriceRangeVnd = readonly [minVnd: number, maxVnd: number];

export interface StopPriceKey {
  seed: number;
  stopId: string;
  day: number;
  itemId: string;
}

export function rollPriceVnd(
  range: PriceRangeVnd,
  key: StopPriceKey,
  seasonMul: number = 1,
): number {
  if (!priceRangeVndSchema.safeParse(range).success) {
    throw new RangeError('Invalid price range');
  }
  if (!Number.isSafeInteger(key.seed)) throw new RangeError('seed must be a safe integer');
  if (!Number.isSafeInteger(key.day) || key.day < 0) {
    throw new RangeError('day must be a nonnegative safe integer');
  }
  if (typeof key.stopId !== 'string' || key.stopId.length === 0) {
    throw new RangeError('stopId must not be empty');
  }
  if (typeof key.itemId !== 'string' || key.itemId.length === 0) {
    throw new RangeError('itemId must not be empty');
  }
  requireRange('seasonMul', seasonMul, 1, 3);

  // Tại sao: JSON giữ ranh giới ID và mọi chữ số/dấu của seed safe integer,
  // tránh mất phần cao khi ép seed thẳng về uint32 và tránh ghép key nhập nhằng.
  const encoded = JSON.stringify([key.seed, key.stopId, key.day, key.itemId]);
  let hash = 0x811c9dc5;
  for (let index = 0; index < encoded.length; index++) {
    hash = Math.imul(hash ^ encoded.charCodeAt(index), 0x01000193);
  }
  // Tại sao: avalanche trộn cả bit cao/thấp để các key gần nhau phân bố gần đều.
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  hash = (hash ^ (hash >>> 16)) >>> 0;
  const [min, max] = range;
  const count = (max - min) / PRICE_STEP_VND + 1;
  const base = min + PRICE_STEP_VND * Math.floor((hash / 0x1_0000_0000) * count);
  // Tại sao: nhân mùa sau khi chọn giá gốc giữ cùng lần bốc giá giữa các mùa.
  return Math.round((base * seasonMul) / PRICE_STEP_VND) * PRICE_STEP_VND;
}

export interface StopPrices {
  meals: Array<{
    id: string;
    specialty: boolean;
    priceVnd: number;
    satiety: number;
    hydration: number;
    stamina: number;
  }>;
  lodgingPerNightVnd: number;
}

export function stopPrices(
  economy: {
    meals: readonly {
      id: string;
      specialty: boolean;
      priceRangeVnd: PriceRangeVnd;
      satiety: number;
      hydration: number;
      stamina: number;
    }[];
    lodgingRangeVnd: PriceRangeVnd;
  },
  season: Pick<SeasonParams, 'mealPriceMul' | 'lodgingPriceMul'>,
  key: { seed: number; stopId: string; day: number },
): StopPrices {
  // Tại sao: kiểm tra cả hai hệ số kể cả khi danh sách món rỗng.
  requireRange('mealPriceMul', season.mealPriceMul, 1, 3);
  requireRange('lodgingPriceMul', season.lodgingPriceMul, 1, 3);
  return {
    meals: economy.meals.map(({ priceRangeVnd, ...meal }) => ({
      ...meal,
      priceVnd: rollPriceVnd(priceRangeVnd, { ...key, itemId: meal.id }, season.mealPriceMul),
    })),
    lodgingPerNightVnd: rollPriceVnd(
      economy.lodgingRangeVnd,
      { ...key, itemId: LODGING_ITEM_ID },
      season.lodgingPriceMul,
    ),
  };
}
