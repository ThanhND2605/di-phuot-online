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

export function tileKey(c: TileCoord): string;
export function tileKey(): string {
  throw new Error('not implemented');
}

export function tileCoordAt(p: Vec2): TileCoord;
export function tileCoordAt(): TileCoord {
  throw new Error('not implemented');
}

export function tileOrigin(c: TileCoord): Vec2;
export function tileOrigin(): Vec2 {
  throw new Error('not implemented');
}

export function tileGridPoint(c: TileCoord, col: number, row: number): Vec2;
export function tileGridPoint(): Vec2 {
  throw new Error('not implemented');
}

export function corridorTiles(points: readonly Vec2[], radiusM: number): TileCoord[];
export function corridorTiles(): TileCoord[] {
  throw new Error('not implemented');
}

export function heightToDm(m: number): number;
export function heightToDm(): number {
  throw new Error('not implemented');
}

export function dmToHeight(dm: number): number;
export function dmToHeight(): number {
  throw new Error('not implemented');
}

export function sampleTileHeightM(tile: TerrainTile, local: Vec2): number;
export function sampleTileHeightM(): number {
  throw new Error('not implemented');
}

export function blockCoordOf(c: TileCoord): TileCoord;
export function blockCoordOf(): TileCoord {
  throw new Error('not implemented');
}

export function blockKey(b: TileCoord): string;
export function blockKey(): string {
  throw new Error('not implemented');
}

export function tilesWithinRadius(p: Vec2, radiusM: number): TileCoord[];
export function tilesWithinRadius(): TileCoord[] {
  throw new Error('not implemented');
}
