import type { NetPos } from '../network/position.ts';
import type { Poi } from './schema.ts';

type SegmentPoi = Pick<Poi, 'distM' | 'offsetM' | 'segmentId'>;

export function poiSegmentId(poi: Pick<Poi, 'segmentId'>, mainSegmentId: string): string {
  void [poi, mainSegmentId];
  throw new Error('not implemented');
}

export function nearestPoiOn<T extends SegmentPoi>(
  pois: readonly T[],
  pos: NetPos,
  mainSegmentId: string,
  // Same default as POI_RADIUS_M in logic.ts.
  maxAlongM = 80,
): T | undefined {
  void [pois, pos, mainSegmentId, maxAlongM];
  throw new Error('not implemented');
}

export function upcomingPoiOn<T extends SegmentPoi>(
  pois: readonly T[],
  pos: NetPos,
  mainSegmentId: string,
  lookaheadM = 300,
): T | undefined {
  void [pois, pos, mainSegmentId, lookaheadM];
  throw new Error('not implemented');
}
