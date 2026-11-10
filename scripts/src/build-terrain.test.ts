import { describe, expect, it, vi } from 'vitest';
import {
  blockCoordOf,
  blockKey,
  corridorTiles,
  createLocalProjection,
  heightToDm,
  tileGridPoint,
  type LatLon,
  type TerrainTile,
  type TileCoord,
  type Vec2,
} from '@phuot/shared';
import { buildTerrainBlocks, type BuildTerrainInput } from './build-terrain.ts';

const origin = { lat: 23, lon: 105 };
const projection = createLocalProjection(origin);
const shortSegment: readonly Vec2[] = [
  { x: 100, y: 100 },
  { x: 400, y: 100 },
];
const twoTiles: readonly Vec2[] = [
  { x: 100, y: 100 },
  { x: 900, y: 100 },
];
const elevationAt = ({ lat, lon }: LatLon): number => 1000 + (lat - 23) * 1e5 + (lon - 105) * 2e4;
const sampler = async (points: readonly LatLon[]): Promise<number[]> => points.map(elevationAt);
const make = (overrides: Partial<BuildTerrainInput> = {}) =>
  buildTerrainBlocks({
    points: shortSegment,
    origin,
    radiusM: 0,
    sampleElevations: sampler,
    ...overrides,
  });

function requireTile(tiles: readonly TerrainTile[], coord: TileCoord): TerrainTile {
  const tile = tiles.find(
    ({ coord: candidate }) => candidate.ix === coord.ix && candidate.iy === coord.iy,
  );
  if (tile === undefined) throw new Error(`Missing tile ${coord.ix}:${coord.iy}`);
  return tile;
}

describe('buildTerrainBlocks', () => {
  it('builds one block with one complete Int16 height grid for a short segment', async () => {
    const blocks = await make();
    expect(blocks).toHaveLength(1);
    expect(blocks.map(({ key, coord }) => ({ key, coord }))).toEqual([
      { key: 'b_0_0', coord: { ix: 0, iy: 0 } },
    ]);
    const tiles = blocks.flatMap((block) => block.tiles);
    expect(tiles.map((tile) => tile.coord)).toEqual([{ ix: 0, iy: 0 }]);
    const tile = requireTile(tiles, { ix: 0, iy: 0 });
    expect(tile.heightsDm).toBeInstanceOf(Int16Array);
    expect(tile.heightsDm).toHaveLength(1089);
  });

  it('projects grid vertices to lat/lon and stores rounded decimetres in row-major order', async () => {
    const blocks = await make();
    const tile = requireTile(
      blocks.flatMap((block) => block.tiles),
      { ix: 0, iy: 0 },
    );
    const vertices = [
      [0, 0],
      [32, 0],
      [0, 32],
      [16, 16],
    ] as const;
    for (const [col, row] of vertices) {
      const point = projection.toLatLon(tileGridPoint(tile.coord, col, row));
      expect(tile.heightsDm[row * 33 + col]).toBe(heightToDm(elevationAt(point)));
    }
  });

  it('keeps all 33 shared edge samples equal between adjacent tiles', async () => {
    const blocks = await make({ points: twoTiles });
    const tiles = blocks.flatMap((block) => block.tiles);
    expect(tiles.map((tile) => tile.coord)).toEqual([
      { ix: 0, iy: 0 },
      { ix: 1, iy: 0 },
    ]);
    const west = requireTile(tiles, { ix: 0, iy: 0 });
    const east = requireTile(tiles, { ix: 1, iy: 0 });
    for (let row = 0; row < 33; row += 1) {
      const expected = heightToDm(
        elevationAt(projection.toLatLon(tileGridPoint(west.coord, 32, row))),
      );
      expect(west.heightsDm[row * 33 + 32]).toBe(expected);
      expect(east.heightsDm[row * 33]).toBe(expected);
    }
  });

  it('splits tiles 3 and 4 across the 4-tile block boundary in sorted order', async () => {
    const blocks = await make({
      points: [
        { x: 2200, y: 100 },
        { x: 1600, y: 100 },
      ],
    });
    expect(
      blocks.map(({ key, coord, tiles }) => ({
        key,
        coord,
        tiles: tiles.map((tile) => tile.coord),
      })),
    ).toEqual([
      { key: 'b_0_0', coord: { ix: 0, iy: 0 }, tiles: [{ ix: 3, iy: 0 }] },
      { key: 'b_1_0', coord: { ix: 1, iy: 0 }, tiles: [{ ix: 4, iy: 0 }] },
    ]);
  });

  it('sorts blocks and their tiles by iy then ix and emits retraced corridor tiles once', async () => {
    const points = [
      { x: 2200, y: 2200 },
      { x: 1100, y: 2200 },
      { x: 1100, y: 1100 },
      { x: 2200, y: 1100 },
      { x: 1100, y: 1100 },
      { x: 1100, y: 2200 },
    ];
    const blocks = await make({
      points,
      sampleElevations: async (samples) => samples.map(() => 100),
    });
    expect(blocks.map((block) => block.key)).toEqual(['b_0_0', 'b_1_0', 'b_0_1', 'b_1_1']);
    const compare = (a: TileCoord, b: TileCoord) => a.iy - b.iy || a.ix - b.ix;
    expect(blocks.map((block) => block.coord)).toEqual(
      blocks.map((block) => block.coord).sort(compare),
    );
    for (const block of blocks) {
      expect(block.key).toBe(blockKey(block.coord));
      const coords = block.tiles.map((tile) => tile.coord);
      expect(coords).toEqual([...coords].sort(compare));
      for (const coord of coords) expect(blockCoordOf(coord)).toEqual(block.coord);
    }
    const coords = blocks.flatMap((block) => block.tiles.map((tile) => tile.coord));
    expect(new Set(coords.map(({ ix, iy }) => `${ix}:${iy}`)).size).toBe(coords.length);
    expect([...coords].sort(compare)).toEqual(corridorTiles(points, 0));
  });

  it('uses floor division to group negative tile coordinates', async () => {
    const blocks = await make({
      points: [
        { x: -100, y: -100 },
        { x: -200, y: -100 },
      ],
    });
    expect(
      blocks.map(({ key, coord, tiles }) => ({
        key,
        coord,
        tiles: tiles.map((tile) => tile.coord),
      })),
    ).toEqual([{ key: 'b_-1_-1', coord: { ix: -1, iy: -1 }, tiles: [{ ix: -1, iy: -1 }] }]);
  });

  it('samples all 2178 vertices in three batches of at most 1000 without losing sample order', async () => {
    const sampleElevations = vi.fn(sampler);
    const blocks = await make({ points: twoTiles, batchSize: 1000, sampleElevations });
    expect(sampleElevations).toHaveBeenCalledTimes(3);
    const sizes = sampleElevations.mock.calls.map(([points]) => points.length);
    expect(sizes.every((size) => size > 0 && size <= 1000)).toBe(true);
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBe(2178);
    for (const tile of blocks.flatMap((block) => block.tiles)) {
      expect(tile.heightsDm).toHaveLength(1089);
      for (let row = 0; row < 33; row += 1) {
        for (let col = 0; col < 33; col += 1) {
          expect(tile.heightsDm[row * 33 + col]).toBe(
            heightToDm(elevationAt(projection.toLatLon(tileGridPoint(tile.coord, col, row)))),
          );
        }
      }
    }
  });

  it('samples two tiles in one call with the default batch size', async () => {
    const sampleElevations = vi.fn(sampler);
    await make({ points: twoTiles, sampleElevations });
    expect(sampleElevations).toHaveBeenCalledTimes(1);
    expect(sampleElevations.mock.calls[0]?.[0]).toHaveLength(2178);
  });

  it('rejects a sampler response with the wrong sample count', async () => {
    await expect(make({ sampleElevations: async () => [100] })).rejects.toThrow(
      /count|length|expected \d+/i,
    );
    await expect(
      make({
        sampleElevations: async (points) => Array.from({ length: points.length + 1 }, () => 100),
      }),
    ).rejects.toThrow(/count|length|expected \d+/i);
  });

  it('rejects NaN in an otherwise complete sampler response', async () => {
    await expect(
      make({ sampleElevations: async (points) => points.map((_, i) => (i === 10 ? NaN : 100)) }),
    ).rejects.toThrow(/finite|NaN/i);
    await expect(
      make({
        sampleElevations: async (points) => points.map((_, i) => (i === 10 ? Infinity : 100)),
      }),
    ).rejects.toThrow(/finite|NaN/i);
  });

  it('propagates a RangeError for heights outside signed Int16 decimetres', async () => {
    await expect(
      make({ sampleElevations: async (points) => points.map(() => 4000) }),
    ).rejects.toThrow(RangeError);
  });

  it('rejects a negative corridor radius', async () => {
    await expect(make({ radiusM: -1 })).rejects.toThrow(RangeError);
  });

  it('rejects a zero batch size', async () => {
    await expect(make({ batchSize: 0 })).rejects.toThrow(RangeError);
  });
});
