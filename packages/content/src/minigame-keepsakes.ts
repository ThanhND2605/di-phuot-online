import { parseKeepsakes } from '@phuot/shared';
import { keepsakes } from './quests.ts';

export const WEAVE_PLACE_ID = 'cong-troi-quan-ba';
export const WEAVE_KEEPSAKE_ID = 'khan-tho-cam-cham';

export const miniGameKeepsakes = parseKeepsakes([{ id: WEAVE_KEEPSAKE_ID, kind: 'neck' }]);

// Danh mục tổng cho tủ và đồ đeo; parse lại để ID trùng giữa hai nguồn bị chặn ngay.
export const allKeepsakes = parseKeepsakes([...keepsakes, ...miniGameKeepsakes]);
