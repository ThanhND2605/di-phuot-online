import { seasonForMonth } from '../season/season.ts';
import type { SeasonId } from '../season/season.ts';
import type { SaveGame } from './schema.ts';

export function saveSeasonId(save: SaveGame, month: number): SeasonId {
  // tại sao: chuyến đã lưu giữ mùa đã chọn; chỉ save cũ mới cần suy ra mùa từ tháng.
  return save.seasonId ?? seasonForMonth(month);
}
