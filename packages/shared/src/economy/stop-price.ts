import { z } from 'zod';
import type { SeasonParams } from '../season/season.ts';

export const PRICE_STEP_VND = 5_000;
export const LODGING_ITEM_ID = 'lodging';
export type PriceRangeVnd = readonly [minVnd: number, maxVnd: number];

export interface StopPriceKey {
  seed: number;
  stopId: string;
  day: number;
  itemId: string;
}

const priceVnd = z.number().int().positive().multipleOf(PRICE_STEP_VND);
// Tại sao: hai đầu mút hợp lệ vẫn cần kiểm tra thứ tự để khoảng có ít nhất một giá.
export const priceRangeVndSchema = z
  .tuple([priceVnd, priceVnd])
  .refine(([min, max]) => min <= max, { message: 'minVnd must not exceed maxVnd' });

export function rollPriceVnd(
  range: PriceRangeVnd,
  key: StopPriceKey,
  seasonMul: number = 1,
): number {
  // Tại sao: chỉ giữ chữ ký API cho test chấp nhận trước khi cài logic ở P2.
  void range;
  void key;
  void seasonMul;
  throw new Error('not implemented');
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
  void economy;
  void season;
  void key;
  throw new Error('not implemented');
}
