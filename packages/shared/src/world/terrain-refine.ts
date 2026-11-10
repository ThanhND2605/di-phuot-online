import type { TerrainTile } from '../terrain/tiles.ts';
import type { MeshData } from './road-ribbon.ts';
import type { RoadCarveOptions } from './terrain-mesh.ts';

export interface RefineOptions {
  refineRadiusM: number;
  maxDepth: number;
}

export function buildRefinedTerrainTileMesh(
  tile: TerrainTile,
  carve: RoadCarveOptions,
  refine: RefineOptions,
): MeshData;
export function buildRefinedTerrainTileMesh(): MeshData {
  throw new RangeError('not implemented');
}
