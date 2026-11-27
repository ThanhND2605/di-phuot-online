import type { NetPos } from '../network/position.ts';
import type { Poi } from './schema.ts';
import { nearestPoi } from './logic.ts';

type SegmentPoi = Pick<Poi, 'distM' | 'offsetM' | 'segmentId'>;

export function poiSegmentId(poi: Pick<Poi, 'segmentId'>, mainSegmentId: string): string {
  return poi.segmentId ?? mainSegmentId;
}

export function nearestPoiOn<T extends SegmentPoi>(
  pois: readonly T[],
  pos: NetPos,
  mainSegmentId: string,
  // Same default as POI_RADIUS_M in logic.ts.
  maxAlongM = 80,
): T | undefined {
  // Distances are local to a segment, so filter before comparing them.
  return nearestPoi(
    pois.filter((poi) => poiSegmentId(poi, mainSegmentId) === pos.segmentId),
    pos.distM,
    maxAlongM,
  );
}

export function upcomingPoiOn<T extends SegmentPoi>(
  pois: readonly T[],
  pos: NetPos,
  mainSegmentId: string,
  lookaheadM = 300,
): T | undefined {
  let upcoming: T | undefined;
  let nearestDelta = Infinity;
  for (const poi of pois) {
    if (poiSegmentId(poi, mainSegmentId) !== pos.segmentId) continue;
    // Reverse travel flips which local distances lie ahead.
    const delta = (poi.distM - pos.distM) * pos.dir;
    if (
      delta > 0 &&
      delta <= lookaheadM &&
      (delta < nearestDelta ||
        (delta === nearestDelta && upcoming !== undefined && poi.offsetM < upcoming.offsetM))
    ) {
      upcoming = poi;
      nearestDelta = delta;
    }
  }
  return upcoming;
}
