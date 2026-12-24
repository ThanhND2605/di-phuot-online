import { haGiangPois } from './pois.ts';

export const KHEN_KEEPSAKE_ID = 'khen-nho';
export const KHEN_STOP_ID = 'pho-co-dong-van';
// Tính từ dữ liệu POI để thêm homestay mới không phải sửa tay; nhà hàng chỉ mang tên homestay thì không tính.
export const KHEN_HOMESTAY_IDS: readonly string[] = haGiangPois.pois
  .filter((poi) => poi.kind === 'lodging' && /homestay/i.test(poi.name))
  .map((poi) => poi.id);

export const POUND_CAKE_PLACE_IDS: readonly string[] = ['meo-vac', 'du-gia'];

export const SHUTTLECOCK_PLACE_IDS: readonly string[] = ['dinh-thu-ho-vuong', 'cot-co-lung-cu'];
export const SHUTTLECOCK_SEASON_ID = 'hoa-dao';

export const HERD_EVENT_ID = 'dan-de-qua-duong';
export const HERD_KEEPSAKE_ID = 'chuong-de';
export const BOAT_PLACE_ID = 'ma-pi-leng';
