import type { LatLon, TerrainTile, TileCoord, Vec2 } from '@phuot/shared';

export interface TerrainBlock {
  key: string;
  coord: TileCoord;
  tiles: TerrainTile[];
}

export interface BuildTerrainInput {
  points: readonly Vec2[];
  origin: LatLon;
  radiusM: number;
  sampleElevations: (points: readonly LatLon[]) => Promise<number[]>;
  batchSize?: number; // Defaults to 50_000.
}

export function buildTerrainBlocks(input: BuildTerrainInput): Promise<TerrainBlock[]>;
export async function buildTerrainBlocks(): Promise<TerrainBlock[]> {
  throw new Error('not implemented');
}
