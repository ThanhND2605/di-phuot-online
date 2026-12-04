import type { SeasonId } from '../season/season.ts';
import type { SaveGame } from './schema.ts';

export function saveSeasonId(save: SaveGame, month: number): SeasonId {
  // Chưa đọc seasonId vì schema sẽ được bổ sung ở task triển khai sau.
  void save;
  void month;
  throw new Error('not implemented');
}
