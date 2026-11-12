import type { Vec2 } from '../geo/projection.ts';
import type { TerrainTile } from '../terrain/tiles.ts';

export const SCENERY_CELL_M = 32;
export const ROAD_CLEAR_M = 14;
export const MAX_SPAWNS_PER_TILE = 160;

export type SceneryKind = 'karst' | 'terrace' | 'tree' | 'corn' | 'house';

export interface ScenerySpawn {
  kind: SceneryKind;
  x: number;
  z: number;
  y: number;
  rotY: number;
  scale: number;
}

export interface PlacementInput {
  tile: TerrainTile;
  road: readonly Vec2[];
  seed: number;
  exclusions?: readonly { x: number; z: number; radiusM: number }[];
}

/**
 * World x/z correspond to Vec2 x/y; height sampling uses tile-local coordinates.
 * Front direction is (sin(rotY), cos(rotY)); zero faces +z, angles wrap to [0, 2π).
 * Houses face the nearest road point within ±0.2 rad.
 * Future implementation: per-cell nextRandom (sim/bike.ts, mulberry32), seeded
 * from seed, tile.coord.ix/iy and cell index, independently of tile load order.
 */
export function placeScenery(input: PlacementInput): ScenerySpawn[] {
  void input;
  throw new Error('not implemented');
}
