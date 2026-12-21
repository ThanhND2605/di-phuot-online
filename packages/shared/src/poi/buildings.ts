import { z } from 'zod';
import { POI_KINDS } from './schema.ts';
import type { Poi, PoiKind } from './schema.ts';
import type { RoadNetwork } from '../network/schema.ts';
import type { Obstacle } from '../ride/obstacles.ts';
import type { GuardRailFile } from '../world/guard-rail-file.ts';
import { TERRAIN_CARVE } from '../terrain/ground-sampler.ts';
import { createLocalProjection } from '../geo/projection.ts';
import { sampleRouteAt } from '../world/route-sampling.ts';
import { poiSegmentId } from './network.ts';
import {
  bounds,
  circleDistance,
  overlaps,
  rectangle,
  rectangleGap,
  roadGap,
  roadIndex,
} from './building-geometry.ts';
import type { Rectangle } from './building-geometry.ts';

export const POI_BUILDING_MODELS = [
  'fuel-station',
  'food-stall',
  'homestay',
  'repair-shop',
] as const;
export const PoiBuildingDefSchema = z
  .object({
    kind: z.enum(POI_KINDS),
    model: z.enum(POI_BUILDING_MODELS),
    halfWidthM: z.number().finite().positive(),
    halfDepthM: z.number().finite().positive(),
  })
  .strict();
export type PoiBuildingDef = z.infer<typeof PoiBuildingDefSchema>;
export const PoiBuildingCatalogSchema = z.array(PoiBuildingDefSchema).superRefine((defs, ctx) => {
  for (const kind of POI_KINDS) {
    if (defs.filter((def) => def.kind === kind).length !== 1) {
      ctx.addIssue({ code: 'custom', message: `Catalog must contain exactly one ${kind}` });
    }
  }
});
export const BUILDING_ROAD_CLEAR_M = TERRAIN_CARVE.halfWidthM + 4;
export const BUILDING_GAP_M = 1;
export const BUILDING_MAX_SHIFT_M = 30;
export const BUILDING_SHIFT_STEP_M = 2;
export interface PoiBuildingPlacement {
  poiId: string;
  kind: PoiKind;
  model: PoiBuildingDef['model'];
  segmentId: string;
  distM: number;
  side: -1 | 1;
  x: number;
  y: number;
  headingRad: number;
  halfWidthM: number;
  halfDepthM: number;
  sign: { x: number; y: number };
  obstacle: Obstacle;
  exclusion: { x: number; y: number; radiusM: number };
}
export function placePoiBuildings(input: {
  network: RoadNetwork;
  mainSegmentId: string;
  pois: readonly Poi[];
  catalog: readonly PoiBuildingDef[];
  guardRails?: GuardRailFile;
  keepOut?: readonly { x: number; y: number; radiusM: number }[];
}): { placed: PoiBuildingPlacement[]; signOnly: string[] } {
  const { network, mainSegmentId, pois, catalog, guardRails, keepOut = [] } = input;
  const projection = createLocalProjection(network.origin);
  const segments = new Map(network.segments.map((segment) => [segment.id, segment]));
  const definitions = new Map(catalog.map((def) => [def.kind, def]));
  const rails = new Map(guardRails?.segments.map((segment) => [segment.id, segment.spans]));
  const nearbyRoads = roadIndex(network.segments);
  const placed: PoiBuildingPlacement[] = [];
  const footprints: { poly: Rectangle; area: ReturnType<typeof bounds> }[] = [];
  const signOnly: string[] = [];
  const shifts = [0];
  for (
    let shift = BUILDING_SHIFT_STEP_M;
    shift <= BUILDING_MAX_SHIFT_M;
    shift += BUILDING_SHIFT_STEP_M
  )
    shifts.push(shift, -shift);
  const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  const ordered = [...pois].sort(
    (a, b) =>
      compare(poiSegmentId(a, mainSegmentId), poiSegmentId(b, mainSegmentId)) ||
      a.distM - b.distM ||
      compare(a.id, b.id),
  );
  // World coordinates can lose a few ulps at a touching clearance boundary.
  const epsilonM = 1e-8;
  for (const poi of ordered) {
    const segmentId = poiSegmentId(poi, mainSegmentId);
    const segment = segments.get(segmentId);
    const def = definitions.get(poi.kind);
    if (!segment || !def || segment.points.length === 0) {
      signOnly.push(poi.id);
      continue;
    }
    const original = sampleRouteAt(segment.points, poi.distM);
    const local = projection.toLocal(poi);
    const trueSide =
      (local.x - original.x) * Math.cos(original.headingRad) -
        (local.y - original.y) * Math.sin(original.headingRad) <
      0
        ? -1
        : 1;
    let placement: PoiBuildingPlacement | undefined;
    for (const side of [trueSide, -trueSide] as const) {
      const buildingSide = side as -1 | 1;
      for (const shift of shifts) {
        const distM = Math.max(0, Math.min(segment.lengthM, poi.distM + shift));
        if (
          rails
            .get(segmentId)
            ?.some(
              (span) =>
                span.side === side &&
                span.fromM <= distM + def.halfWidthM &&
                span.toM >= distM - def.halfWidthM,
            )
        )
          continue;
        const anchor = sampleRouteAt(segment.points, distM);
        const rightX = Math.cos(anchor.headingRad),
          rightY = -Math.sin(anchor.headingRad);
        const offset = side * (BUILDING_ROAD_CLEAR_M + def.halfDepthM);
        const x = anchor.x + rightX * offset,
          y = anchor.y + rightY * offset;
        const headingRad = anchor.headingRad - (side * Math.PI) / 2;
        const poly = rectangle({ x, y }, headingRad, def.halfWidthM, def.halfDepthM);
        const area = bounds(poly);
        if (
          nearbyRoads(bounds(poly, BUILDING_ROAD_CLEAR_M)).some(
            (edge) => roadGap(poly, edge) < BUILDING_ROAD_CLEAR_M - epsilonM,
          )
        )
          continue;
        if (
          footprints.some(
            (other) =>
              overlaps(bounds(poly, BUILDING_GAP_M), other.area) &&
              rectangleGap(poly, other.poly) < BUILDING_GAP_M - epsilonM,
          )
        )
          continue;
        if (keepOut.some((circle) => circleDistance(poly, circle) < circle.radiusM - epsilonM))
          continue;
        const signOffset = side * (TERRAIN_CARVE.halfWidthM + 2.1);
        placement = {
          poiId: poi.id,
          kind: poi.kind,
          model: def.model,
          segmentId,
          distM,
          side: buildingSide,
          x,
          y,
          headingRad,
          halfWidthM: def.halfWidthM,
          halfDepthM: def.halfDepthM,
          sign: { x: anchor.x + rightX * signOffset, y: anchor.y + rightY * signOffset },
          obstacle: {
            shape: 'box',
            kind: 'house',
            x,
            y,
            halfWidthM: def.halfWidthM,
            halfLengthM: def.halfDepthM,
            headingRad,
          },
          exclusion: { x, y, radiusM: Math.hypot(def.halfWidthM, def.halfDepthM) + 2 },
        };
        footprints.push({ poly, area });
        break;
      }
      if (placement) break;
    }
    if (placement) placed.push(placement);
    else signOnly.push(poi.id);
  }
  return { placed, signOnly };
}
