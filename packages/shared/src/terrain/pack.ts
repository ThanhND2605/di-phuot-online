import type { TerrainTile } from './tiles.ts';

export const TERRAIN_PACK_MAGIC = 'PCT1';
export const TERRAIN_PACK_VERSION = 1;

export function encodeTerrainPack(tiles: readonly TerrainTile[]): Uint8Array;
export function encodeTerrainPack(): Uint8Array {
  throw new Error('not implemented');
}

export function decodeTerrainPack(bytes: Uint8Array): TerrainTile[];
export function decodeTerrainPack(): TerrainTile[] {
  throw new Error('not implemented');
}
