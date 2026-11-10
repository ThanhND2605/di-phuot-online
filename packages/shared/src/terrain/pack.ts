import { TERRAIN_GRID_SIZE, TERRAIN_TILE_SIZE_M, tileKey } from './tiles.ts';
import type { TerrainTile } from './tiles.ts';

export const TERRAIN_PACK_MAGIC = 'PCT1';
export const TERRAIN_PACK_VERSION = 1;

const HEADER_BYTES = 16;
const SAMPLE_COUNT = TERRAIN_GRID_SIZE * TERRAIN_GRID_SIZE;
const RECORD_BYTES = 8 + SAMPLE_COUNT * 2;

export function encodeTerrainPack(tiles: readonly TerrainTile[]): Uint8Array {
  if (tiles.length > 0xffffffff) {
    throw new RangeError('tile count exceeds header capacity');
  }
  const seen = new Set<string>();
  for (const tile of tiles) {
    const { ix, iy } = tile.coord;
    if (
      !Number.isInteger(ix) ||
      !Number.isInteger(iy) ||
      ix < -2147483648 ||
      ix > 2147483647 ||
      iy < -2147483648 ||
      iy > 2147483647
    ) {
      throw new RangeError('tile coordinates must fit signed Int32');
    }
    if (tile.heightsDm.length !== SAMPLE_COUNT) {
      throw new RangeError('height grid length must be 1089 samples');
    }
    const key = tileKey(tile.coord);
    if (seen.has(key)) throw new RangeError('duplicate tile coordinates');
    seen.add(key);
  }

  const bytes = new Uint8Array(HEADER_BYTES + tiles.length * RECORD_BYTES);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < TERRAIN_PACK_MAGIC.length; i += 1) {
    view.setUint8(i, TERRAIN_PACK_MAGIC.charCodeAt(i));
  }
  view.setUint16(4, TERRAIN_PACK_VERSION, true);
  view.setUint16(6, TERRAIN_GRID_SIZE, true);
  view.setUint32(8, TERRAIN_TILE_SIZE_M, true);
  view.setUint32(12, tiles.length, true);
  let offset = HEADER_BYTES;
  for (const tile of tiles) {
    view.setInt32(offset, tile.coord.ix, true);
    view.setInt32(offset + 4, tile.coord.iy, true);
    for (const [i, height] of tile.heightsDm.entries()) {
      view.setInt16(offset + 8 + i * 2, height, true);
    }
    offset += RECORD_BYTES;
  }
  return bytes;
}

export function decodeTerrainPack(bytes: Uint8Array): TerrainTile[] {
  if (bytes.byteLength < HEADER_BYTES) throw new RangeError('incomplete terrain pack header');
  // DataView respects subarray bounds and supports unaligned, odd-offset buffers.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < TERRAIN_PACK_MAGIC.length; i += 1) {
    if (view.getUint8(i) !== TERRAIN_PACK_MAGIC.charCodeAt(i)) {
      throw new RangeError('invalid terrain pack magic');
    }
  }
  if (view.getUint16(4, true) !== TERRAIN_PACK_VERSION) {
    throw new RangeError('unsupported terrain pack version');
  }
  if (view.getUint16(6, true) !== TERRAIN_GRID_SIZE) {
    throw new RangeError('invalid terrain pack grid size');
  }
  if (view.getUint32(8, true) !== TERRAIN_TILE_SIZE_M) {
    throw new RangeError('invalid terrain pack tile size');
  }
  const count = view.getUint32(12, true);
  // Check before allocating records so corrupt counts cannot trigger excessive allocation.
  if (bytes.byteLength !== HEADER_BYTES + count * RECORD_BYTES) {
    throw new RangeError('terrain pack length does not match tile count');
  }

  const tiles: TerrainTile[] = [];
  const seen = new Set<string>();
  for (let offset = HEADER_BYTES; offset < bytes.byteLength; offset += RECORD_BYTES) {
    const coord = { ix: view.getInt32(offset, true), iy: view.getInt32(offset + 4, true) };
    const key = tileKey(coord);
    if (seen.has(key)) throw new RangeError('duplicate tile coordinates');
    seen.add(key);
    const heightsDm = new Int16Array(SAMPLE_COUNT);
    for (let i = 0; i < SAMPLE_COUNT; i += 1) {
      heightsDm[i] = view.getInt16(offset + 8 + i * 2, true);
    }
    tiles.push({ coord, heightsDm });
  }
  return tiles;
}
