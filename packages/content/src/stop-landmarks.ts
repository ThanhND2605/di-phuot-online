import { LandmarkSchema, type LandmarkDef } from './landmarks.ts';
import { haGiangNetwork } from './network.ts';
import { sampleRouteAt } from '@phuot/shared';

// Surveyed compact terraces: offsets move the model, never the passport coordinates.
export const stopLandmarkSites: Readonly<
  Record<string, { alongM: number; side: number; turnDeg: number } | undefined>
> = {
  'doc-bac-sum': { alongM: -15, side: -1, turnDeg: 30 },
  'doc-tham-ma': { alongM: -35, side: 1, turnDeg: 45 },
  // The gentler shelf before Yen Minh keeps the compact grove's downhill base low.
  'yen-minh': { alongM: -30, side: 1, turnDeg: 0 },
};

// Road-relative sides are authored explicitly: east of Km 0, south of the old
// street and market, west of Du Gia. Keep the source coordinates at the stop.
export const stopLandmarks: readonly LandmarkDef[] = [
  ['ha-giang', 'tp-ha-giang', 1, 10],
  ['ha-giang', 'pho-co-dong-van', 1, 16],
  ['ha-giang', 'meo-vac', -1, 16],
  ['vong-du-gia', 'du-gia', 1, 16],
  ['ha-giang', 'doc-bac-sum', -1, 10],
  ['ha-giang', 'doc-tham-ma', 1, 11],
  ['ha-giang', 'yen-minh', 1, 16],
].map(([segmentId, id, side, exclusionM]) => {
  const segment = haGiangNetwork.segments.find((s) => s.id === segmentId);
  const stop = segment?.stops.find((s) => s.id === id);
  if (segment === undefined || stop === undefined) throw new Error(`Missing stop: ${id}`);
  const i = Math.max(
    1,
    segment.points.findIndex((p) => p.distM >= stop.distM),
  );
  const a = segment.points[i - 1]!;
  const b = segment.points[i]!;
  const site = stopLandmarkSites[String(id)];
  const headingDeg =
    site === undefined
      ? undefined
      : (((Math.PI / 2 - sampleRouteAt(segment.points, stop.distM + site.alongM).headingRad) *
          180) /
          Math.PI +
          (site.side === 1 ? 180 : 0) +
          site.turnDeg +
          360) %
        360;
  return LandmarkSchema.parse({
    id,
    stopId: id,
    lat: stop.lat,
    lon: stop.lon,
    exclusionM,
    headingDeg:
      headingDeg ??
      ((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + (side === 1 ? 180 : 0) + 360) % 360,
    source: `packages/content/networks/ha-giang.json#${segmentId}/${id}`,
  });
});
