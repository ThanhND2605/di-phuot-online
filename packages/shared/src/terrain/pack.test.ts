import { describe, expect, it } from 'vitest';

import {
  TERRAIN_PACK_MAGIC,
  TERRAIN_PACK_VERSION,
  decodeTerrainPack,
  encodeTerrainPack,
} from './pack.ts';
import type { TerrainTile } from './tiles.ts';

const HEADER_BYTES = 16;
const RECORD_BYTES = 8 + 1089 * 2;

function makeTiles(): TerrainTile[] {
  return [
    { coord: { ix: -3, iy: 4 }, heightsDm: Int16Array.from({ length: 1089 }, (_, i) => i - 544) },
    { coord: { ix: 2, iy: -5 }, heightsDm: new Int16Array(1089).fill(14973) },
    { coord: { ix: 0, iy: 0 }, heightsDm: new Int16Array(1089).fill(-1234) },
  ].map((tile) => {
    tile.heightsDm[0] = -32768;
    tile.heightsDm[1] = 32767;
    tile.heightsDm[2] = 0;
    return tile;
  });
}

function expectTilesEqual(actual: readonly TerrainTile[], expected: readonly TerrainTile[]): void {
  expect(actual).toHaveLength(expected.length);
  for (const [i, tile] of expected.entries()) {
    const decoded = actual[i];
    if (decoded === undefined) throw new Error(`missing tile ${i}`);
    expect(decoded.coord).toEqual(tile.coord);
    expect(decoded.heightsDm).toBeInstanceOf(Int16Array);
    expect(decoded.heightsDm).toHaveLength(1089);
    expect(Array.from(decoded.heightsDm)).toEqual(Array.from(tile.heightsDm));
  }
}

// Independent wire fixture: decoder tests must not rely on a matching encoder bug.
function wireFixture(): Uint8Array {
  const bytes = new Uint8Array(HEADER_BYTES + RECORD_BYTES);
  bytes.set([0x50, 0x43, 0x54, 0x31, 1, 0, 33, 0, 0, 2, 0, 0, 1, 0, 0, 0]);
  const view = new DataView(bytes.buffer);
  view.setInt32(16, -3, true);
  view.setInt32(20, 4, true);
  view.setInt16(24, -32768, true);
  view.setInt16(26, 32767, true);
  view.setInt16(28, 0, true);
  view.setInt16(30, -1234, true);
  view.setInt16(bytes.length - 2, 14973, true);
  return bytes;
}

function fixtureTile(): TerrainTile {
  const heightsDm = new Int16Array(1089);
  heightsDm[0] = -32768;
  heightsDm[1] = 32767;
  heightsDm[2] = 0;
  heightsDm[3] = -1234;
  heightsDm[1088] = 14973;
  return { coord: { ix: -3, iy: 4 }, heightsDm };
}

describe('terrain pack format', () => {
  it('declares PCT1 magic and format version 1', () => {
    expect(TERRAIN_PACK_MAGIC).toBe('PCT1');
    expect(TERRAIN_PACK_VERSION).toBe(1);
  });

  it('round-trips three signed coordinates and every Int16 sample in original order', () => {
    const tiles = makeTiles();
    expectTilesEqual(decodeTerrainPack(encodeTerrainPack(tiles)), tiles);
  });

  it.each([0, 1, 3])('encodes %s tiles with exact byte size and little-endian header', (count) => {
    const bytes = encodeTerrainPack(makeTiles().slice(0, count));
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.byteLength).toBe(16 + count * (8 + 1089 * 2));
    expect(Array.from(bytes.subarray(0, 4))).toEqual([0x50, 0x43, 0x54, 0x31]);
    expect(String.fromCharCode(...bytes.subarray(0, 4))).toBe('PCT1');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint16(4, true)).toBe(1);
    expect(view.getUint16(6, true)).toBe(33);
    expect(view.getUint32(8, true)).toBe(512);
    expect(view.getUint32(12, true)).toBe(count);
  });

  it('writes signed coordinates and samples at exact record offsets in little endian', () => {
    const tiles = makeTiles();
    const bytes = encodeTerrainPack(tiles);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (const [i, tile] of tiles.entries()) {
      const offset = 16 + i * RECORD_BYTES;
      expect(view.getInt32(offset, true)).toBe(tile.coord.ix);
      expect(view.getInt32(offset + 4, true)).toBe(tile.coord.iy);
      for (const [j, height] of tile.heightsDm.entries()) {
        expect(view.getInt16(offset + 8 + j * 2, true)).toBe(height);
      }
    }
    expect(Array.from(bytes.subarray(16, 24))).toEqual([253, 255, 255, 255, 4, 0, 0, 0]);
    expect(Array.from(bytes.subarray(24, 30))).toEqual([0, 128, 255, 127, 0, 0]);
  });

  it('encodes the independent fixture byte for byte', () => {
    expect(encodeTerrainPack([fixtureTile()])).toEqual(wireFixture());
  });

  it('decodes an independent little-endian fixture including the last sample', () => {
    expectTilesEqual(decodeTerrainPack(wireFixture()), [fixtureTile()]);
  });

  it('accepts an empty pack with exactly a 16-byte header', () => {
    const bytes = new Uint8Array([0x50, 0x43, 0x54, 0x31, 1, 0, 33, 0, 0, 2, 0, 0, 0, 0, 0, 0]);
    expect(decodeTerrainPack(bytes)).toEqual([]);
  });

  it('decodes encoded bytes in a larger ArrayBuffer at odd byteOffset 3', () => {
    const tiles = makeTiles();
    const bytes = encodeTerrainPack(tiles);
    const buffer = new ArrayBuffer(bytes.length + 11);
    new Uint8Array(buffer).fill(0xa5);
    new Uint8Array(buffer, 3, bytes.length).set(bytes);
    const view = new Uint8Array(buffer, 3, bytes.length);
    expect(view.byteOffset).toBe(3);
    expectTilesEqual(decodeTerrainPack(view), tiles);
  });

  it('decodes the independent fixture in an odd-offset view, ignoring surrounding bytes', () => {
    const bytes = wireFixture();
    const buffer = new ArrayBuffer(bytes.length + 11);
    new Uint8Array(buffer).fill(0xa5);
    new Uint8Array(buffer, 3, bytes.length).set(bytes);
    expectTilesEqual(decodeTerrainPack(new Uint8Array(buffer, 3, bytes.length)), [fixtureTile()]);
  });
});

describe('terrain pack validation', () => {
  const corruptions: {
    name: string;
    corrupt: (bytes: Uint8Array) => Uint8Array;
    reason: RegExp;
  }[] = [
    {
      name: 'wrong magic',
      corrupt: (bytes) => {
        bytes[0] = 0;
        return bytes;
      },
      reason: /magic|PCT1/i,
    },
    {
      name: 'unsupported version 2',
      corrupt: (bytes) => {
        new DataView(bytes.buffer).setUint16(4, 2, true);
        return bytes;
      },
      reason: /version/i,
    },
    {
      name: 'wrong grid size',
      corrupt: (bytes) => {
        new DataView(bytes.buffer).setUint16(6, 32, true);
        return bytes;
      },
      reason: /grid/i,
    },
    {
      name: 'wrong tile size',
      corrupt: (bytes) => {
        new DataView(bytes.buffer).setUint32(8, 256, true);
        return bytes;
      },
      reason: /tile.?size|tile.*size/i,
    },
    {
      name: 'one missing final byte',
      corrupt: (bytes) => bytes.slice(0, -1),
      reason: /length|size|truncat|incomplete|short|data/i,
    },
    {
      name: 'one extra byte',
      corrupt: (bytes) => {
        const extra = new Uint8Array(bytes.length + 1);
        extra.set(bytes);
        return extra;
      },
      reason: /length|size|extra|trailing|data/i,
    },
    {
      name: 'count larger than available data',
      corrupt: (bytes) => {
        new DataView(bytes.buffer).setUint32(12, 2, true);
        return bytes;
      },
      reason: /count|length|size|truncat|incomplete|short|data/i,
    },
    {
      name: 'count smaller than available data',
      corrupt: (bytes) => {
        new DataView(bytes.buffer).setUint32(12, 0, true);
        return bytes;
      },
      reason: /count|length|size|extra|trailing|data/i,
    },
    {
      name: 'incomplete header',
      corrupt: (bytes) => bytes.slice(0, 15),
      reason: /header|length|size|truncat|incomplete|short|data/i,
    },
  ];

  it.each(corruptions)(
    'rejects $name with an Error explaining the reason',
    ({ corrupt, reason }) => {
      const bytes = corrupt(wireFixture());
      expect(() => decodeTerrainPack(bytes)).toThrow(Error);
      expect(() => decodeTerrainPack(bytes)).toThrow(reason);
    },
  );

  it.each([1088, 1090])('rejects a height array with %s samples', (length) => {
    expect(() =>
      encodeTerrainPack([{ coord: { ix: 0, iy: 0 }, heightsDm: new Int16Array(length) }]),
    ).toThrow(RangeError);
  });

  it('rejects duplicate coordinates even with separate objects and a different tile between them', () => {
    const tiles = makeTiles();
    tiles.push({ coord: { ix: -3, iy: 4 }, heightsDm: new Int16Array(1089).fill(42) });
    expect(() => encodeTerrainPack(tiles)).toThrow(RangeError);
  });
});
