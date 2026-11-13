import { PoiSchema, createLocalProjection } from '@phuot/shared';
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
