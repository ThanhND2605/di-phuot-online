import { expect, it } from 'vitest';
import type { TerrainTile } from '../terrain/tiles.ts';
import { TERRAIN_GRID_SIZE } from '../terrain/tiles.ts';
import { buildRefinedTerrainTileMesh, ROAD_PROXIMITY_REACH_M } from './terrain-refine.ts';

const tile: TerrainTile = {
  coord: { ix: 0, iy: 0 },
  heightsDm: new Int16Array(TERRAIN_GRID_SIZE ** 2),
};
const carve = { halfWidthM: 3.5, shoulderM: 4, blendM: 24, sinkM: 0.3 };
const refine = { refineRadiusM: 64, maxDepth: 2 };
const road = (x: number) => [
  { x, y: -100, elevM: 0, distM: 0 },
  { x, y: 700, elevM: 0, distM: 800 },
];

it('tells every ground vertex how close the nearest of all roads is', () => {
  const mesh = buildRefinedTerrainTileMesh(
    tile,
    { polylines: [road(101), road(140)], ...carve },
    refine,
  );
  expect(mesh.nearRoad).toHaveLength(mesh.positions.length / 3);
  let close = 0;
  mesh.nearRoad.forEach((value, i) => {
    const x = mesh.positions[i * 3]!;
    const metres = Math.min(Math.abs(x - 101), Math.abs(x - 140));
    expect(value).toBeCloseTo(Math.max(0, 1 - metres / ROAD_PROXIMITY_REACH_M), 5);
    if (value > 0) close++;
  });
  expect(close).toBeGreaterThan(500);
});

it('is zero everywhere on a tile without a road', () => {
  const mesh = buildRefinedTerrainTileMesh(tile, { polylines: [road(5000)], ...carve }, refine);
  expect(mesh.nearRoad.every((value) => value === 0)).toBe(true);
});
