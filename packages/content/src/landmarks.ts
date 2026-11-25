import { PoiSchema, createLocalProjection } from '@phuot/shared';
import { haGiangNetwork } from './network.ts';
import { haGiangRoute } from './routes.ts';

// Reuse the shared Zod primitives without introducing another dependency.
export const LandmarkSchema = PoiSchema.pick({ id: true, lat: true, lon: true })
  .extend({
    stopId: PoiSchema.shape.id.optional(),
    headingDeg: PoiSchema.shape.distM.max(360),
    exclusionM: PoiSchema.shape.distM.positive(),
    source: PoiSchema.shape.name.min(1),
  })
  .strict();
export type LandmarkDef = ReturnType<typeof LandmarkSchema.parse>;

const projection = createLocalProjection(haGiangRoute.origin);
function definition(id: string, exclusionM: number, lat?: number, lon?: number): LandmarkDef {
  const stop = haGiangRoute.stops.find((s) => s.id === id);
  const coordinate = { lat: lat ?? stop!.lat, lon: lon ?? stop!.lon };
  const local = projection.toLocal(coordinate);
  const nearest = haGiangRoute.points.reduce((a, b) =>
    Math.hypot(a.x - local.x, a.y - local.y) < Math.hypot(b.x - local.x, b.y - local.y) ? a : b,
  );
  return LandmarkSchema.parse({
    id,
    ...coordinate,
    ...(stop ? { stopId: id } : {}),
    headingDeg:
      ((Math.atan2(nearest.x - local.x, local.y - nearest.y) * 180) / Math.PI + 360) % 360,
    exclusionM,
    source: stop
      ? `packages/content/routes/ha-giang.json#${id}`
      : 'https://hagiangstay.com/en/guide/check-in/nui-co-tien-quan-ba',
  });
}
export const landmarks: readonly LandmarkDef[] = [
  definition('cong-troi-quan-ba', 40),
  definition('nui-doi-co-tien', 290, 23.06422, 105.00082),
  definition('dinh-thu-ho-vuong', 65),
  definition('ma-pi-leng', 40),
];

// The stop is the parking area; face the stairs toward the road from its left-hand hill.
const lungCu = haGiangNetwork.segments.find((segment) => segment.id === 'lung-cu-cot-co')!;
const flagStop = lungCu.stops.find((stop) => stop.id === 'cot-co-lung-cu')!;
const end = lungCu.points.at(-1)!;
const approach = lungCu.points.at(-2)!;
export const branchLandmarks: readonly LandmarkDef[] = [
  LandmarkSchema.parse({
    id: flagStop.id,
    stopId: flagStop.id,
    lat: flagStop.lat,
    lon: flagStop.lon,
    headingDeg: ((Math.atan2(end.y - approach.y, end.x - approach.x) * 180) / Math.PI + 360) % 360,
    exclusionM: 70,
    source: 'packages/content/networks/ha-giang.json#lung-cu-cot-co/cot-co-lung-cu',
  }),
];
