// Local (x east, y north, metres) -> world (X = x, Y = elevation up, Z = -y).
// Every mesh uses positions relative to its world anchor to preserve Float32 precision.

import type { TerrainTile } from '../terrain/tiles.ts';
import type { MeshData } from './road-ribbon.ts';
import type { RoutePointLike } from './route-sampling.ts';

export interface RoadCarveOptions {
  points: readonly RoutePointLike[];
  halfWidthM: number;
  shoulderM: number;
  blendM: number;
  sinkM: number;
}

export function buildTerrainTileMesh(tile: TerrainTile, carve?: RoadCarveOptions): MeshData;
export function buildTerrainTileMesh(): MeshData {
  throw new Error('not implemented');
}
