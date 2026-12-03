import { parseWaterFile } from '@phuot/shared';
import waterJson from '../water/ha-giang.json' with { type: 'json' };

export const haGiangWater = parseWaterFile(waterJson);
