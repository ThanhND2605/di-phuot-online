import { parseTrip } from '@phuot/shared';

export const haGiangTrip = parseTrip({
  mainSegmentId: 'ha-giang',
  busStopId: 'meo-vac',
  loopSegmentId: 'vong-du-gia',
  progressExcludedJunctionIds: ['nga-ba-ql34'],
});
