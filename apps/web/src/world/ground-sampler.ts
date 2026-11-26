import {
  createTerrainCarver,
  sampleTileHeightM,
  TERRAIN_TILE_SIZE_M,
  tileOrigin,
} from '@phuot/shared';
import type { NetworkRoadCarveOptions, TerrainTile } from '@phuot/shared';

export function createGroundSampler(
  getTile: (key: string) => TerrainTile | undefined,
  carve: NetworkRoadCarveOptions,
) {
  const cache = new Map<
    string,
    { tile: TerrainTile; carver: ReturnType<typeof createTerrainCarver> }
  >();
  const local = { x: 0, y: 0 };
  return {
    groundElevM(x: number, y: number, fallbackElevM: number): number {
      const fallback = Number.isFinite(fallbackElevM) ? fallbackElevM : 0;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return fallback;
      // Streaming owns tile lifetime; do not retain carvers for evicted meshes.
      for (const [key, entry] of cache) if (getTile(key) !== entry.tile) cache.delete(key);
      const ix = Math.floor(x / TERRAIN_TILE_SIZE_M);
      const iy = Math.floor(y / TERRAIN_TILE_SIZE_M);
      let key = `${ix}:${iy}`;
      let tile = getTile(key);
      // A boundary belongs to both closed grids, even while one mesh is still loading.
      if (!tile && x === ix * TERRAIN_TILE_SIZE_M) {
        key = `${ix - 1}:${iy}`;
        tile = getTile(key);
      }
      if (!tile && y === iy * TERRAIN_TILE_SIZE_M) {
        key = `${ix}:${iy - 1}`;
        tile = getTile(key);
        if (!tile && x === ix * TERRAIN_TILE_SIZE_M) {
          key = `${ix - 1}:${iy - 1}`;
          tile = getTile(key);
        }
      }
      if (!tile) return fallback;
      let entry = cache.get(key);
      if (!entry) {
        entry = { tile, carver: createTerrainCarver(tileOrigin(tile.coord), carve) };
        cache.set(key, entry);
      }
      local.x = x - tile.coord.ix * TERRAIN_TILE_SIZE_M;
      local.y = y - tile.coord.iy * TERRAIN_TILE_SIZE_M;
      const height = entry.carver.height(x, y, sampleTileHeightM(tile, local));
      return Number.isFinite(height) ? height : fallback;
    },
  };
}
