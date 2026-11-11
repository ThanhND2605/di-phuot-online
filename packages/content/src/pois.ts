import { parsePoiFile } from '@phuot/shared';
import poisJson from '../pois/ha-giang.json';

export const haGiangPois = parsePoiFile(poisJson);
