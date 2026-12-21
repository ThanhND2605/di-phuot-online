import { z } from 'zod';
import { POI_KINDS } from './schema.ts';
import type { Poi, PoiKind } from './schema.ts';
import type { RoadNetwork } from '../network/schema.ts';
import type { Obstacle } from '../ride/obstacles.ts';
import type { GuardRailFile } from '../world/guard-rail-file.ts';
import { TERRAIN_CARVE } from '../terrain/ground-sampler.ts';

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
  void input;
  throw new Error('not implemented');
}
