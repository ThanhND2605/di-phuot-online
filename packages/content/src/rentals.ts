import { parseRentalPoints } from '@phuot/shared';
import { haGiangRoute } from './routes.ts';

// Nguồn: đề xuất theo điểm dừng tuyến ha-giang.json; chỉnh theo thực tế sau.
const rentalStopIds = ['tp-ha-giang', 'yen-minh', 'pho-co-dong-van', 'meo-vac'];
export const rentalPoints = parseRentalPoints(
  rentalStopIds.map((stopId) => {
    const stop = haGiangRoute.stops.find((entry) => entry.id === stopId);
    if (!stop) throw new Error(`Missing rental route stop: ${stopId}`);
    return {
      id: `${stopId}-rental`,
      stopId,
      segmentId: haGiangRoute.id,
      distM: stop.distM,
    };
  }),
);
