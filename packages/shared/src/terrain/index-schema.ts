export interface TerrainIndex {
  schemaVersion: 1;
  routeId: string;
  tileSizeM: 512;
  gridSize: 33;
  radiusM: number;
  attribution: string[];
  blocks: string[];
}

export function parseTerrainIndex(data: unknown): TerrainIndex;
export function parseTerrainIndex(): TerrainIndex {
  throw new Error('not implemented');
}
