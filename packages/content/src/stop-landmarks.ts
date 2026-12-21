import { LandmarkSchema, type LandmarkDef } from './landmarks.ts';
import { haGiangNetwork } from './network.ts';

// Road-relative sides are authored explicitly: east of Km 0, south of the old
// street and market, west of Du Gia. Keep the source coordinates at the stop.
export const stopLandmarks: readonly LandmarkDef[] = [
  ['ha-giang', 'tp-ha-giang', 1, 10],
  ['ha-giang', 'pho-co-dong-van', 1, 16],
  ['ha-giang', 'meo-vac', -1, 16],
  ['vong-du-gia', 'du-gia', 1, 16],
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
  return LandmarkSchema.parse({
    id,
    stopId: id,
    lat: stop.lat,
    lon: stop.lon,
    exclusionM,
    headingDeg:
      ((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + (side === 1 ? 180 : 0) + 360) % 360,
    source: `packages/content/networks/ha-giang.json#${segmentId}/${id}`,
  });
});
