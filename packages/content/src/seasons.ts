import type { SeasonId, SeasonParams } from '@phuot/shared';

// Chưa nạp dữ liệu để test chấp nhận phát hiện phần S1 còn thiếu.
export const seasons: readonly SeasonParams[] = [];

export function seasonById(id: SeasonId): SeasonParams {
  void id;
  throw new Error('not implemented');
}
