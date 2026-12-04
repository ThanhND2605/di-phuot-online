import type { z } from 'zod';
import type { SeasonParams } from '../season/season.ts';
import type { economySchema } from './schema.ts';

export function seasonalEconomy(
  economy: z.infer<typeof economySchema>,
  season: Pick<SeasonParams, 'mealPriceMul' | 'lodgingPriceMul'>,
): z.infer<typeof economySchema> {
  // Stub giữ đúng hợp đồng kiểu để test chấp nhận thất bại ở hành vi chưa triển khai.
  void economy;
  void season;
  throw new Error('not implemented');
}
