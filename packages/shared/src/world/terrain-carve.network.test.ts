import { describe, expect, it } from 'vitest';
import type { TerrainTile } from '../terrain/tiles.ts';
import type { MeshData } from './road-ribbon.ts';
import type { RoutePointLike } from './route-sampling.ts';
import { createTerrainCarver } from './terrain-carve.ts';
import { buildTerrainTileMesh } from './terrain-mesh.ts';
import { buildRefinedTerrainTileMesh } from './terrain-refine.ts';

const dimensions = { halfWidthM: 3.5, shoulderM: 4, blendM: 24, sinkM: 0.3 };
const refine = { refineRadiusM: 64, maxDepth: 2 };
const tile = (ix = 0): TerrainTile => ({
  coord: { ix, iy: 0 },
  heightsDm: new Int16Array(1089).fill(10000),
});
const line = (x: number, y: number, endX: number, endY: number, height = 990): RoutePointLike[] => [
  { x, y, elevM: height, distM: 0 },
  { x: endX, y: endY, elevM: height, distM: Math.hypot(endX - x, endY - y) },
];
function vertices(mesh: MeshData) {
  return Array.from({ length: mesh.positions.length / 3 }, (_, i) => ({
    x: mesh.anchor.x + mesh.positions[i * 3]!,
    y: -mesh.anchor.z - mesh.positions[i * 3 + 2]!,
    h: mesh.positions[i * 3 + 1]!,
  }));
}
function height(mesh: MeshData, x: number, y: number) {
  const point = vertices(mesh).find((v) => v.x === x && v.y === y);
  if (point === undefined) throw new Error(`Missing vertex ${x},${y}`);
  return point.h;
}

describe('terrain carving with independent road polylines', () => {
  it('matches the complete legacy mesh for one polyline, including a sloping bend', () => {
    const points = [
      { x: -32, y: 128, elevM: 990, distM: 0 },
      { x: 256, y: 256, elevM: 995, distM: 320 },
      { x: 544, y: 128, elevM: 980, distM: 640 },
    ];
    const legacy = { points, ...dimensions };
    const network = { polylines: [points], ...dimensions };
    expect(buildTerrainTileMesh(tile(), network)).toEqual(buildTerrainTileMesh(tile(), legacy));
    const mesh = buildRefinedTerrainTileMesh(tile(), network, refine);
    expect(mesh).toEqual(buildRefinedTerrainTileMesh(tile(), legacy, refine));
    expect(height(mesh, 0, 0)).toBe(1000);
    expect(height(mesh, 256, 256)).toBeLessThanOrEqual(994.7001);
  });

  it('carves roads 2 km apart independently without carving the connecting gap', () => {
    const a = line(0, 256, 512, 256);
    const b = line(2512, 256, 3024, 256, 980);
    const network = { polylines: [a, b], ...dimensions };
    for (const [ix, points, x, expected] of [
      [0, a, 256, 989.7],
      [5, b, 2816, 979.7],
    ] as const) {
      const mesh = buildRefinedTerrainTileMesh(tile(ix), network, refine);
      expect(mesh).toEqual(
        buildRefinedTerrainTileMesh(tile(ix), { points, ...dimensions }, refine),
      );
      expect(height(mesh, x, 256)).toBeCloseTo(expected, 4);
    }
    const middle = buildRefinedTerrainTileMesh(tile(2), network, refine);
    expect(height(middle, 1280, 256)).toBe(1000);
    expect(middle.positions).toEqual(buildTerrainTileMesh(tile(2)).positions);
    expect(middle.indices.length).toBe(6144);
  });

  it('takes the lower independently carved surface, even when the lower road is farther away', () => {
    const a = line(-32, 256, 544, 256);
    const b = line(-32, 272, 544, 272, 980);
    const ab = { polylines: [a, b], ...dimensions };
    const ba = { polylines: [b, a], ...dimensions };
    const mesh = buildRefinedTerrainTileMesh(tile(), ab, refine);
    expect(mesh).toEqual(buildRefinedTerrainTileMesh(tile(), ba, refine));
    // At y=256 the farther road is 16 m away: smoothstep((16-7.5)/24).
    expect(height(mesh, 256, 256)).toBeCloseTo(985.5352955005787, 4);
    expect(height(mesh, 256, 272)).toBeCloseTo(979.7, 4);
    const carver = createTerrainCarver({ x: 0, y: 0 }, ab);
    // Do not include the raw terrain in the minimum: legacy carving can raise it.
    expect(carver.height(256, 272, 900)).toBeCloseTo(963.9154676649306, 4);
  });

  it('keeps all vertices in both road footprints below the sloping T junction by the sink clearance', () => {
    const main = line(-32, 256, 544, 256);
    const branch = [
      { x: 256, y: 256, elevM: 990, distM: 0 },
      { x: 256, y: 544, elevM: 980, distM: 288 },
    ];
    const mesh = buildRefinedTerrainTileMesh(
      tile(),
      { polylines: [main, branch], ...dimensions },
      refine,
    );
    expect(mesh).toEqual(
      buildRefinedTerrainTileMesh(tile(), { polylines: [branch, main], ...dimensions }, refine),
    );
    let mainCount = 0;
    let branchCount = 0;
    for (const { x, y, h } of vertices(mesh)) {
      if (Math.abs(y - 256) <= 3.5) {
        expect(h).toBeLessThanOrEqual(989.7 + 0.0001);
        mainCount++;
      }
      if (Math.abs(x - 256) <= 3.5 && y >= 256) {
        expect(h).toBeLessThanOrEqual(990 - ((y - 256) * 10) / 288 - 0.3 + 0.0001);
        branchCount++;
      }
    }
    expect(mainCount).toBe(129);
    expect(branchCount).toBe(65);
    expect(height(mesh, 256, 400)).toBeCloseTo(984.7, 4);
  });

  it('has identical complete shared-edge heights and samples where a branch crosses adjacent tiles', () => {
    const roads = [line(32, 32, 32, 480), line(256, 128, 768, 384, 980)];
    const options = { polylines: roads, ...dimensions };
    const left = buildRefinedTerrainTileMesh(tile(), options, refine);
    const right = buildRefinedTerrainTileMesh(tile(1), options, refine);
    const edge = (mesh: MeshData) =>
      vertices(mesh)
        .filter((v) => v.x === 512)
        .sort((a, b) => a.y - b.y);
    expect(edge(left)).toEqual(edge(right));
    expect(edge(left).length).toBeGreaterThan(33);
    expect(height(left, 512, 256)).toBeCloseTo(979.7, 4);
    expect(height(right, 512, 256)).toBeCloseTo(979.7, 4);
  });

  it('accepts empty and one-point polylines without inventing edges', () => {
    const mesh = buildTerrainTileMesh(tile(), {
      polylines: [[], [{ x: 256, y: 256, elevM: 0, distM: 0 }]],
      ...dimensions,
    });
    expect(mesh).toEqual(buildTerrainTileMesh(tile()));
    expect(height(mesh, 256, 256)).toBe(1000);
  });
});
