import { describe, expect, it } from 'vitest';

import type { Vec2 } from '../geo/projection.ts';
import {
  TERRAIN_BLOCK_TILES,
  TERRAIN_GRID_SIZE,
  TERRAIN_GRID_STEP_M,
  TERRAIN_TILE_SIZE_M,
  blockCoordOf,
  blockKey,
  corridorTiles,
  dmToHeight,
  heightToDm,
  sampleTileHeightM,
  tileCoordAt,
  tileGridPoint,
  tileKey,
  tileOrigin,
  tilesWithinRadius,
} from './tiles.ts';
import type { TerrainTile, TileCoord } from './tiles.ts';

function makeTile(heightDm: (col: number, row: number) => number): TerrainTile {
  return {
    coord: { ix: -2, iy: 3 },
    heightsDm: Int16Array.from({ length: 1089 }, (_, i) => heightDm(i % 33, Math.floor(i / 33))),
  };
}

function expectSortedUnique(coords: readonly TileCoord[]): void {
  expect(new Set(coords.map(({ ix, iy }) => `${ix}:${iy}`)).size).toBe(coords.length);
  expect(coords).toEqual([...coords].sort((a, b) => a.iy - b.iy || a.ix - b.ix));
}

// Independent point-to-closed-square oracle; deliberately does not use production helpers.
function distanceToSquare(point: Vec2, coord: TileCoord): number {
  const dx = Math.max(coord.ix * 512 - point.x, 0, point.x - (coord.ix + 1) * 512);
  const dy = Math.max(coord.iy * 512 - point.y, 0, point.y - (coord.iy + 1) * 512);
  return Math.hypot(dx, dy);
}

const horizontal: readonly Vec2[] = [
  { x: 100, y: 100 },
  { x: 900, y: 100 },
];

describe('terrain tile coordinates', () => {
  it('uses 512 m tiles, 33 vertices, 16 m steps and 4 tiles per block', () => {
    expect(TERRAIN_TILE_SIZE_M).toBe(512);
    expect(TERRAIN_GRID_SIZE).toBe(33);
    expect(TERRAIN_GRID_STEP_M).toBe(16);
    expect(TERRAIN_BLOCK_TILES).toBe(4);
  });

  it.each([
    [0, 0, 0, 0],
    [511.9, 511.9, 0, 0],
    [512, 0, 1, 0],
    [-0.1, -0.1, -1, -1],
    [-512, -513, -1, -2],
  ])('maps (%s, %s) to tile (%s, %s) using floor', (x, y, ix, iy) => {
    expect(tileCoordAt({ x, y })).toEqual({ ix, iy });
  });

  it('returns the southwest origin and a grid vertex in metres', () => {
    expect(tileOrigin({ ix: -1, iy: 2 })).toEqual({ x: -512, y: 1024 });
    expect(tileGridPoint({ ix: 1, iy: 0 }, 32, 16)).toEqual({ x: 1024, y: 256 });
    expect(tileGridPoint({ ix: -1, iy: 2 }, 0, 0)).toEqual({ x: -512, y: 1024 });
  });

  it('shares east/west and north/south vertices with adjacent tiles', () => {
    expect(tileGridPoint({ ix: -1, iy: -1 }, 32, 7)).toEqual({ x: 0, y: -400 });
    expect(tileGridPoint({ ix: 0, iy: -1 }, 0, 7)).toEqual({ x: 0, y: -400 });
    expect(tileGridPoint({ ix: 2, iy: -1 }, 9, 32)).toEqual({ x: 1168, y: 0 });
    expect(tileGridPoint({ ix: 2, iy: 0 }, 9, 0)).toEqual({ x: 1168, y: 0 });
  });

  it.each([
    [33, 0],
    [1.5, 0],
    [-1, 0],
    [0, 33],
    [0, 1.5],
    [0, -1],
    [NaN, 0],
    [0, NaN],
  ])('rejects invalid grid column %s or row %s', (col, row) => {
    expect(() => tileGridPoint({ ix: 0, iy: 0 }, col, row)).toThrow(RangeError);
  });

  it('formats tile and block keys with negative signs intact', () => {
    expect(tileKey({ ix: -3, iy: 4 })).toBe('-3:4');
    expect(blockKey({ ix: -1, iy: 0 })).toBe('b_-1_0');
    expect(blockKey({ ix: 2, iy: -3 })).toBe('b_2_-3');
  });

  it.each([
    [-1, -1, -1, -1],
    [3, 4, 0, 1],
    [-4, -5, -1, -2],
    [0, 0, 0, 0],
  ])('maps tile (%s, %s) to block (%s, %s)', (ix, iy, bx, by) => {
    expect(blockCoordOf({ ix, iy })).toEqual({ ix: bx, iy: by });
  });
});

describe('corridorTiles', () => {
  it('includes every square crossed by a horizontal segment at zero radius', () => {
    expect(corridorTiles(horizontal, 0)).toEqual([
      { ix: 0, iy: 0 },
      { ix: 1, iy: 0 },
    ]);
  });

  it('includes the exact 450 m corridor in sorted order without duplicates', () => {
    const coords = corridorTiles(horizontal, 450);
    expect(coords).toEqual([
      { ix: -1, iy: -1 },
      { ix: 0, iy: -1 },
      { ix: 1, iy: -1 },
      { ix: 2, iy: -1 },
      { ix: -1, iy: 0 },
      { ix: 0, iy: 0 },
      { ix: 1, iy: 0 },
      { ix: 2, iy: 0 },
      { ix: -1, iy: 1 },
      { ix: 0, iy: 1 },
      { ix: 1, iy: 1 },
      { ix: 2, iy: 1 },
    ]);
    expect(coords).not.toContainEqual({ ix: 0, iy: 2 });
    expectSortedUnique(coords);
  });

  it('includes all squares touching diagonal endpoints and the shared middle corner', () => {
    expect(
      corridorTiles(
        [
          { x: 0, y: 0 },
          { x: 1024, y: 1024 },
        ],
        0,
      ),
    ).toEqual([
      { ix: -1, iy: -1 },
      { ix: 0, iy: -1 },
      { ix: -1, iy: 0 },
      { ix: 0, iy: 0 },
      { ix: 1, iy: 0 },
      { ix: 0, iy: 1 },
      { ix: 1, iy: 1 },
      { ix: 2, iy: 1 },
      { ix: 1, iy: 2 },
      { ix: 2, iy: 2 },
    ]);
  });

  it('measures Euclidean distance to corners and includes exact tangency', () => {
    const points = [
      { x: 515, y: 516 },
      { x: 520, y: 516 },
    ];
    expect(corridorTiles(points, 5)).toContainEqual({ ix: 0, iy: 0 });
    expect(corridorTiles(points, 4.999)).not.toContainEqual({ ix: 0, iy: 0 });
  });

  it('deduplicates a retraced polyline with repeated vertices', () => {
    expect(
      corridorTiles(
        [
          { x: 100, y: 100 },
          { x: 900, y: 100 },
          { x: 900, y: 100 },
          { x: 100, y: 100 },
        ],
        0,
      ),
    ).toEqual([
      { ix: 0, iy: 0 },
      { ix: 1, iy: 0 },
    ]);
  });

  it.each([{ points: [] }, { points: [{ x: 0, y: 0 }] }])(
    'rejects fewer than two points: $points',
    ({ points }) => {
      expect(() => corridorTiles(points, 0)).toThrow(RangeError);
    },
  );

  it.each([-1, NaN])('rejects invalid radius %s', (radius) => {
    expect(() => corridorTiles(horizontal, radius)).toThrow(RangeError);
  });

  it('covers seeded zigzag vertices and has dense-sample evidence for every returned square', () => {
    let seed = 0x4c04a;
    const random = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const points: Vec2[] = Array.from({ length: 12 }, (_, i) => ({
      x: -1500 + i * 270 + random() * 120,
      y: (i % 2 === 0 ? -1 : 1) * (200 + random() * 700),
    }));
    const radius = 137;
    const coords = corridorTiles(points, radius);
    expect(coords).toHaveLength(25);
    expectSortedUnique(coords);
    for (const point of points) {
      expect(coords).toContainEqual({
        ix: Math.floor(point.x / 512),
        iy: Math.floor(point.y / 512),
      });
    }

    const samples: Vec2[] = [];
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1];
      const b = points[i];
      if (a === undefined || b === undefined) throw new Error('missing zigzag endpoint');
      // At most 0.1 m between samples; this fixed seed has no near-tangent candidate squares.
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.1);
      for (let j = 0; j <= steps; j += 1) {
        samples.push({ x: a.x + ((b.x - a.x) * j) / steps, y: a.y + ((b.y - a.y) * j) / steps });
      }
    }
    for (const coord of coords) {
      expect(samples.some((point) => distanceToSquare(point, coord) <= radius + 1e-6)).toBe(true);
    }
  });
});

describe('tilesWithinRadius', () => {
  it('returns just the containing square for an interior point at zero radius', () => {
    expect(tilesWithinRadius({ x: 256, y: 256 }, 0)).toEqual([{ ix: 0, iy: 0 }]);
  });

  it('returns the four squares around the origin in row-major order', () => {
    expect(tilesWithinRadius({ x: 0, y: 0 }, 1)).toEqual([
      { ix: -1, iy: -1 },
      { ix: 0, iy: -1 },
      { ix: -1, iy: 0 },
      { ix: 0, iy: 0 },
    ]);
  });

  it('includes nearby squares but excludes x=1024 at radius 600', () => {
    const coords = tilesWithinRadius({ x: 256, y: 256 }, 600);
    expect(coords).toEqual([
      { ix: -1, iy: -1 },
      { ix: 0, iy: -1 },
      { ix: 1, iy: -1 },
      { ix: -1, iy: 0 },
      { ix: 0, iy: 0 },
      { ix: 1, iy: 0 },
      { ix: -1, iy: 1 },
      { ix: 0, iy: 1 },
      { ix: 1, iy: 1 },
    ]);
    expect(coords).not.toContainEqual({ ix: 2, iy: 0 });
    expectSortedUnique(coords);
  });

  it('uses Euclidean corner distance with inclusive radius', () => {
    expect(tilesWithinRadius({ x: 515, y: 516 }, 5)).toContainEqual({ ix: 0, iy: 0 });
    expect(tilesWithinRadius({ x: 515, y: 516 }, 4.999)).not.toContainEqual({ ix: 0, iy: 0 });
  });
});

describe('height conversion', () => {
  it('rounds metres to decimetres, normalizing negative zero for comparison', () => {
    expect(heightToDm(1497.34)).toBe(14973);
    expect(heightToDm(1497.36)).toBe(14974);
    expect(heightToDm(-0.04) + 0).toBe(0);
    expect(heightToDm(-1.26)).toBe(-13);
  });

  it('accepts both Int16 limits', () => {
    expect(heightToDm(-3276.8)).toBe(-32768);
    expect(heightToDm(3276.7)).toBe(32767);
  });

  it.each([3300, -3300, 3276.71, -3276.81, NaN, Infinity, -Infinity])(
    'rejects unrepresentable height %s before rounding',
    (height) => {
      expect(() => heightToDm(height)).toThrow(RangeError);
    },
  );

  it('converts signed decimetres back to metres', () => {
    expect(dmToHeight(14973)).toBeCloseTo(1497.3, 10);
    expect(dmToHeight(-32768)).toBeCloseTo(-3276.8, 10);
    expect(dmToHeight(32767)).toBeCloseTo(3276.7, 10);
    expect(dmToHeight(0)).toBe(0);
  });
});

describe('sampleTileHeightM', () => {
  it.each([
    [0, 0],
    [512, 512],
    [8, 24],
    [233.25, 451.5],
    [-5, 600],
  ])('samples a flat 1000 m tile at local (%s, %s), clamping outside points', (x, y) => {
    expect(
      sampleTileHeightM(
        makeTile(() => 10000),
        { x, y },
      ),
    ).toBe(1000);
  });

  it.each([
    [8, 0.5],
    [16, 1],
    [512, 32],
  ])('samples the x slope at %s m as %s m', (x, height) => {
    // col * 10 dm gives 32 m at column 32, not 3.2 m.
    const tile = makeTile((col) => col * 10);
    expect(sampleTileHeightM(tile, { x, y: 173 })).toBeCloseTo(height, 10);
  });

  it('increases row heights northward from the south edge', () => {
    const tile = makeTile((_, row) => row * 10);
    expect(sampleTileHeightM(tile, { x: 173, y: 0 })).toBe(0);
    expect(sampleTileHeightM(tile, { x: 173, y: 8 })).toBeCloseTo(0.5, 10);
    expect(sampleTileHeightM(tile, { x: 173, y: 16 })).toBe(1);
    expect(sampleTileHeightM(tile, { x: 173, y: 512 })).toBe(32);
  });

  it('interpolates all four corners bilinearly inside a cell', () => {
    const tile = makeTile((col, row) => col * row * 4);
    expect(sampleTileHeightM(tile, { x: 8, y: 8 })).toBeCloseTo(0.1, 10);
    expect(sampleTileHeightM(tile, { x: 4, y: 12 })).toBeCloseTo(0.075, 10);
    expect(sampleTileHeightM(tile, { x: 24, y: 40 })).toBeCloseTo(1.5, 10);
  });

  it.each([
    [-5, 600, 320],
    [600, -5, 32],
    [-5, -5, 0],
    [600, 600, 352],
  ])('clamps local (%s, %s) to a sloped tile edge of height %s m', (x, y, height) => {
    expect(
      sampleTileHeightM(
        makeTile((col, row) => row * 100 + col * 10),
        { x, y },
      ),
    ).toBe(height);
  });
});
