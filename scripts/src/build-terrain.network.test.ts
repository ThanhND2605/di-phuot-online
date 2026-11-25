import { describe, expect, it } from 'vitest';
import type { LatLon, TileCoord, Vec2 } from '@phuot/shared';
import { buildTerrainBlocks } from './build-terrain.ts';

const origin = { lat: 23, lon: 105 };
const points: readonly Vec2[] = [
  { x: 100, y: 100 },
  { x: 400, y: 100 },
];
const sampleElevations = async (samples: readonly LatLon[]): Promise<number[]> =>
  samples.map(() => 500);
const input = { origin, points, radiusM: 0, sampleElevations };
const compare = (a: TileCoord, b: TileCoord): number => a.iy - b.iy || a.ix - b.ix;

describe('buildTerrainBlocks network corridors', () => {
  it('1. covers disconnected roads 10 km apart without a fictitious connecting corridor', async () => {
    const blocks = await buildTerrainBlocks({
      ...input,
      extraPolylines: [
        [
          { x: 10_100, y: 100 },
          { x: 10_400, y: 100 },
        ],
      ],
    });
    expect(blocks.map((block) => block.key)).toEqual(['b_0_0', 'b_4_0', 'b_5_0']);
    const coords = blocks.flatMap((block) => block.tiles.map((tile) => tile.coord));
    // Exact union also excludes every tile along the invented 400–10100 m connector.
    expect(coords).toEqual([
      { ix: 0, iy: 0 },
      { ix: 19, iy: 0 },
      { ix: 20, iy: 0 },
    ]);
    expect(coords.filter(({ ix }) => ix === Math.floor(5200 / 512))).toEqual([]);
  });

  it('2. deduplicates overlapping tiles and sorts blocks and tiles by iy then ix', async () => {
    const blocks = await buildTerrainBlocks({
      ...input,
      points: [
        { x: 2200, y: 2200 },
        { x: 1100, y: 2200 },
      ],
      extraPolylines: [
        [
          { x: 1600, y: 2200 },
          { x: 1100, y: 2200 },
          { x: 1100, y: 1100 },
          { x: 2200, y: 1100 },
        ],
      ],
    });
    expect(blocks.map((block) => block.key)).toEqual(['b_0_0', 'b_1_0', 'b_0_1', 'b_1_1']);
    expect(blocks.map((block) => block.coord)).toEqual(
      blocks.map((block) => block.coord).sort(compare),
    );
    for (const block of blocks) {
      const coords = block.tiles.map((tile) => tile.coord);
      expect(coords).toEqual([...coords].sort(compare));
    }
    const coords = blocks.flatMap((block) => block.tiles.map((tile) => tile.coord));
    expect(new Set(coords.map(({ ix, iy }) => `${ix}:${iy}`)).size).toBe(coords.length);
    expect([...coords].sort(compare)).toEqual([
      { ix: 2, iy: 2 },
      { ix: 3, iy: 2 },
      { ix: 4, iy: 2 },
      { ix: 2, iy: 3 },
      { ix: 2, iy: 4 },
      { ix: 3, iy: 4 },
      { ix: 4, iy: 4 },
    ]);
  });

  it('3. preserves the complete legacy result with omitted or empty extraPolylines', async () => {
    const legacy = await buildTerrainBlocks(input);
    expect(await buildTerrainBlocks({ ...input })).toEqual(legacy);
    expect(await buildTerrainBlocks({ ...input, extraPolylines: [] })).toEqual(legacy);
  });
});
