import type { Vec2 } from '../geo/projection.ts';

export const TERRAIN_TILE_SIZE_M = 512;
export const TERRAIN_GRID_SIZE = 33;
export const TERRAIN_GRID_STEP_M = 16;
export const TERRAIN_BLOCK_TILES = 4;

export interface TileCoord {
  ix: number;
  iy: number;
}

export interface TerrainTile {
  coord: TileCoord;
  // Row-major: row 0 is south, column 0 is west; 33 * 33 decimetre samples.
  heightsDm: Int16Array;
}

export function tileKey(c: TileCoord): string {
  return `${c.ix}:${c.iy}`;
}

export function tileCoordAt(p: Vec2): TileCoord {
  return {
    ix: Math.floor(p.x / TERRAIN_TILE_SIZE_M),
    iy: Math.floor(p.y / TERRAIN_TILE_SIZE_M),
  };
}

export function tileOrigin(c: TileCoord): Vec2 {
  return { x: c.ix * TERRAIN_TILE_SIZE_M, y: c.iy * TERRAIN_TILE_SIZE_M };
}

export function tileGridPoint(c: TileCoord, col: number, row: number): Vec2 {
  if (
    !Number.isInteger(col) ||
    !Number.isInteger(row) ||
    col < 0 ||
    col >= TERRAIN_GRID_SIZE ||
    row < 0 ||
    row >= TERRAIN_GRID_SIZE
  ) {
    throw new RangeError('grid column and row must be integers between 0 and 32');
  }
  const origin = tileOrigin(c);
  return {
    x: origin.x + col * TERRAIN_GRID_STEP_M,
    y: origin.y + row * TERRAIN_GRID_STEP_M,
  };
}

function pointSquareDistance(p: Vec2, west: number, south: number): number {
  return Math.hypot(
    Math.max(west - p.x, 0, p.x - (west + TERRAIN_TILE_SIZE_M)),
    Math.max(south - p.y, 0, p.y - (south + TERRAIN_TILE_SIZE_M)),
  );
}

function pointSegmentDistance(x: number, y: number, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  // A repeated vertex is a point, so projection must avoid dividing by zero.
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared));
  return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
}

function segmentSquareDistance(a: Vec2, b: Vec2, west: number, south: number): number {
  const east = west + TERRAIN_TILE_SIZE_M;
  const north = south + TERRAIN_TILE_SIZE_M;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const sw = dx * (south - a.y) - dy * (west - a.x);
  const se = dx * (south - a.y) - dy * (east - a.x);
  const nw = dx * (north - a.y) - dy * (west - a.x);
  const ne = dx * (north - a.y) - dy * (east - a.x);

  // The square's two axes and the segment's normal are all separating axes.
  // Inclusive overlap on all three also detects edge and corner contact.
  if (
    Math.max(a.x, b.x) >= west &&
    Math.min(a.x, b.x) <= east &&
    Math.max(a.y, b.y) >= south &&
    Math.min(a.y, b.y) <= north &&
    Math.min(sw, se, nw, ne) <= 0 &&
    Math.max(sw, se, nw, ne) >= 0
  ) {
    return 0;
  }

  // For disjoint shapes a nearest pair includes an endpoint or a square corner.
  return Math.min(
    pointSquareDistance(a, west, south),
    pointSquareDistance(b, west, south),
    pointSegmentDistance(west, south, a, b),
    pointSegmentDistance(east, south, a, b),
    pointSegmentDistance(west, north, a, b),
    pointSegmentDistance(east, north, a, b),
  );
}

export function corridorTiles(points: readonly Vec2[], radiusM: number): TileCoord[] {
  if (points.length < 2 || !Number.isFinite(radiusM) || radiusM < 0) {
    throw new RangeError('corridor requires at least two points and a finite nonnegative radius');
  }
  const selected = new Map<string, TileCoord>();
  let previous: Vec2 | undefined;
  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      throw new RangeError('corridor points must have finite coordinates');
    }
    if (previous !== undefined) {
      // Ceil minus one includes the square to the west/south at an exact boundary.
      // Per-segment bounds keep work local even for a long, winding route.
      const minX = Math.ceil((Math.min(previous.x, point.x) - radiusM) / TERRAIN_TILE_SIZE_M) - 1;
      const minY = Math.ceil((Math.min(previous.y, point.y) - radiusM) / TERRAIN_TILE_SIZE_M) - 1;
      const maxX = Math.floor((Math.max(previous.x, point.x) + radiusM) / TERRAIN_TILE_SIZE_M);
      const maxY = Math.floor((Math.max(previous.y, point.y) + radiusM) / TERRAIN_TILE_SIZE_M);
      for (let iy = minY; iy <= maxY; iy += 1) {
        for (let ix = minX; ix <= maxX; ix += 1) {
          const coord = { ix, iy };
          const key = tileKey(coord);
          if (selected.has(key)) continue;
          if (
            segmentSquareDistance(
              previous,
              point,
              ix * TERRAIN_TILE_SIZE_M,
              iy * TERRAIN_TILE_SIZE_M,
            ) <= radiusM
          ) {
            selected.set(key, coord);
          }
        }
      }
    }
    previous = point;
  }
  return [...selected.values()].sort((a, b) => a.iy - b.iy || a.ix - b.ix);
}

export function heightToDm(m: number): number {
  // Validate metres first so rounding cannot hide an out-of-range source height.
  if (!Number.isFinite(m) || m < -3276.8 || m > 3276.7) {
    throw new RangeError('height must fit signed Int16 decimetres');
  }
  return Math.round(m * 10);
}

export function dmToHeight(dm: number): number {
  return dm / 10;
}

export function sampleTileHeightM(tile: TerrainTile, local: Vec2): number {
  const x = Math.max(0, Math.min(TERRAIN_TILE_SIZE_M, local.x)) / TERRAIN_GRID_STEP_M;
  const y = Math.max(0, Math.min(TERRAIN_TILE_SIZE_M, local.y)) / TERRAIN_GRID_STEP_M;
  // Use the final cell at 512 m with interpolation weight 1 to stay inside the grid.
  const col = Math.min(TERRAIN_GRID_SIZE - 2, Math.floor(x));
  const row = Math.min(TERRAIN_GRID_SIZE - 2, Math.floor(y));
  const tx = x - col;
  const ty = y - row;
  const index = row * TERRAIN_GRID_SIZE + col;
  const sw = tile.heightsDm[index];
  const se = tile.heightsDm[index + 1];
  const nw = tile.heightsDm[index + TERRAIN_GRID_SIZE];
  const ne = tile.heightsDm[index + TERRAIN_GRID_SIZE + 1];
  if (sw === undefined || se === undefined || nw === undefined || ne === undefined) {
    throw new RangeError('height grid must contain the sampled cell');
  }
  return dmToHeight((sw * (1 - tx) + se * tx) * (1 - ty) + (nw * (1 - tx) + ne * tx) * ty);
}

export function blockCoordOf(c: TileCoord): TileCoord {
  return {
    ix: Math.floor(c.ix / TERRAIN_BLOCK_TILES),
    iy: Math.floor(c.iy / TERRAIN_BLOCK_TILES),
  };
}

export function blockKey(b: TileCoord): string {
  return `b_${b.ix}_${b.iy}`;
}

export function tilesWithinRadius(p: Vec2, radiusM: number): TileCoord[] {
  // A zero-length segment shares the same closed-square distance and boundary rules.
  return corridorTiles([p, p], radiusM);
}
