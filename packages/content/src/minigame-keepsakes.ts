import { parseKeepsakes } from '@phuot/shared';
import { HERD_KEEPSAKE_ID, KHEN_KEEPSAKE_ID } from './minigame-places.ts';
import { keepsakes } from './quests.ts';

export const WEAVE_PLACE_ID = 'cong-troi-quan-ba';
export const WEAVE_KEEPSAKE_ID = 'khan-tho-cam-cham';

export const THROW_CON_PLACE_ID = 'du-gia';
export const THROW_CON_SEASON_ID = 'hoa-dao';
export const THROW_CON_KEEPSAKE_ID = 'qua-con-du-gia';

export const miniGameKeepsakes = parseKeepsakes([
  { id: WEAVE_KEEPSAKE_ID, kind: 'neck' },
  { id: THROW_CON_KEEPSAKE_ID, kind: 'bag-charm' },
  { id: KHEN_KEEPSAKE_ID, kind: 'bag-charm' },
  { id: HERD_KEEPSAKE_ID, kind: 'bag-charm' },
]);

// Danh mục tổng cho tủ và đồ đeo; parse lại để ID trùng giữa hai nguồn bị chặn ngay.
export const allKeepsakes = parseKeepsakes([...keepsakes, ...miniGameKeepsakes]);
