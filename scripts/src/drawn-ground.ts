import {
  createTerrainCarver,
  sampleTileHeightM,
  TERRAIN_TILE_SIZE_M,
  tileCoordAt,
  tileKey,
  tileOrigin,
  type NetworkRoadCarveOptions,
  type TerrainTile,
} from '@phuot/shared';

/** The finest step of the ground that is drawn near a road, as set in terrain.worker.ts. */
const STEP_M = 4;
const SIDE = TERRAIN_TILE_SIZE_M / STEP_M + 1;

interface Grid {
  readonly tile: TerrainTile;
  readonly heights: Float32Array;
  readonly originX: number;
  readonly originY: number;
  carver?: ReturnType<typeof createTerrainCarver>;
}

/**
 * Height of the ground as the game draws it beside a road. Millions of questions about the same
 * few hundred tiles, so every corner of the drawn mesh is worked out once and then kept.
 */
export function createDrawnGround(
  tiles: ReadonlyMap<string, TerrainTile>,
  carve: NetworkRoadCarveOptions,
): (x: number, y: number) => number | undefined {
  const grids = new Map<string, Grid>();
  const cornerM = (grid: Grid, column: number, row: number): number => {
    const at = row * SIDE + column;
    const known = grid.heights[at]!;
    if (!Number.isNaN(known)) return known;
    const [x, y] = [column * STEP_M, row * STEP_M];
    grid.carver ??= createTerrainCarver({ x: grid.originX, y: grid.originY }, carve);
    const raw = sampleTileHeightM(grid.tile, { x, y });
    return (grid.heights[at] = grid.carver.height(grid.originX + x, grid.originY + y, raw));
  };
  return (x, y) => {
    const coord = tileCoordAt({ x, y });
    const key = tileKey(coord);
    let grid = grids.get(key);
    if (!grid) {
      const tile = tiles.get(key);
      if (!tile) return undefined;
      const origin = tileOrigin(coord);
      const heights = new Float32Array(SIDE * SIDE).fill(NaN);
      grids.set(key, (grid = { tile, heights, originX: origin.x, originY: origin.y }));
    }
    const u = (x - grid.originX) / STEP_M;
    const v = (y - grid.originY) / STEP_M;
    const column = Math.min(SIDE - 2, Math.floor(u));
    const row = Math.min(SIDE - 2, Math.floor(v));
    const [s, t] = [u - column, v - row];
    return (
      (cornerM(grid, column, row) * (1 - s) + cornerM(grid, column + 1, row) * s) * (1 - t) +
      (cornerM(grid, column, row + 1) * (1 - s) + cornerM(grid, column + 1, row + 1) * s) * t
    );
  };
}
