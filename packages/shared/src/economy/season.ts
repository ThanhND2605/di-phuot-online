import type { z } from 'zod';
import type { SeasonParams } from '../season/season.ts';
import { requireRange } from '../sim/validate.ts';
import type { economySchema } from './schema.ts';

export function seasonalEconomy(
  economy: z.infer<typeof economySchema>,
  season: Pick<SeasonParams, 'mealPriceMul' | 'lodgingPriceMul'>,
): z.infer<typeof economySchema> {
  requireRange('mealPriceMul', season.mealPriceMul, 1, 3);
  requireRange('lodgingPriceMul', season.lodgingPriceMul, 1, 3);
  // tại sao: làm tròn nghìn có thể thấp hơn giá gốc lẻ, nên phải chặn dưới bằng giá gốc.
  const price = (base: number, mul: number) =>
    Math.max(base, Math.round((base * mul) / 1000) * 1000);
  // tại sao: tạo object và món ăn mới để bảng giá theo mùa không sửa dữ liệu đầu vào.
  return {
    ...economy,
    meals: economy.meals.map((meal) => ({
      ...meal,
      priceVnd: price(meal.priceVnd, season.mealPriceMul),
    })),
    lodgingPerNightVnd: price(economy.lodgingPerNightVnd, season.lodgingPriceMul),
  };
}
