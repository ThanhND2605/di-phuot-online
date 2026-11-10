import { describe, expect, it } from 'vitest';

import { TERRAIN_GRID_SIZE, TERRAIN_TILE_SIZE_M } from '../terrain/tiles.ts';
import { buildRoadRibbon } from './road-ribbon.ts';
import type { MeshData } from './road-ribbon.ts';
import type { RoutePointLike } from './route-sampling.ts';
import { buildRefinedTerrainTileMesh } from './terrain-refine.ts';

// Production copies: apps/web/src/world/terrain-config.ts (carve),
// streamers.ts (ribbon lift), terrain.worker.ts (refinement).
// Keep shared tests independent of the web application's imports/dependencies.
const carve = { halfWidthM: 3.5, shoulderM: 4, blendM: 24, sinkM: 0.3 };
const ribbonOptions = { halfWidthM: 3.5, liftM: 0.15 };
const refine = { refineRadiusM: 64, maxDepth: 2 };
const step = 0.25;
// Nominal straight-road clearance is lift + sink = 0.45 m. Require only 5 cm,
// leaving 40 cm for interpolation while still rejecting visible penetration.
const minimumClearanceM = 0.05;
type Vertex = readonly [number, number, number];
type Triangle = readonly [Vertex, Vertex, Vertex];

function component(values: Float32Array | Uint32Array, index: number): number {
  const value = values[index];
  if (value === undefined || !Number.isFinite(value)) throw new Error(`Invalid component ${index}`);
  return value;
}

function vertex(mesh: MeshData, index: number): Vertex {
  return [
    mesh.anchor.x + component(mesh.positions, index * 3),
    mesh.anchor.y + component(mesh.positions, index * 3 + 1),
    mesh.anchor.z + component(mesh.positions, index * 3 + 2),
  ];
}

function triangles(mesh: MeshData): Triangle[] {
  expect(mesh.indices.length).toBeGreaterThan(0);
  expect(mesh.indices.length % 3).toBe(0);
  const result: Triangle[] = [];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    result.push([
      vertex(mesh, component(mesh.indices, i)),
      vertex(mesh, component(mesh.indices, i + 1)),
      vertex(mesh, component(mesh.indices, i + 2)),
    ]);
  }
  return result;
}

// Independent point-in-triangle and barycentric height oracle in world XZ.
// Neither route projection nor production sampling/carving helpers are used.
function heightAt([a, b, c]: Triangle, x: number, z: number): number | undefined {
  const determinant = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
  if (Math.abs(determinant) < 1e-12) throw new Error('Degenerate surface triangle');
  const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / determinant;
  const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / determinant;
  const w = 1 - u - v;
  if (Math.min(u, v, w) < -1e-9) return undefined;
  return u * a[1] + v * b[1] + w * c[1];
}

function bounds(triangle: Triangle, axis: 0 | 2): readonly [number, number] {
  return [Math.min(...triangle.map((v) => v[axis])), Math.max(...triangle.map((v) => v[axis]))];
}

function measureClearance(points: readonly RoutePointLike[]) {
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) throw new Error('Missing route');
  const ribbon = triangles(buildRoadRibbon(points, first.distM, last.distM, ribbonOptions));
  const allVertices = ribbon.flat();
  const minX = Math.min(...allVertices.map((v) => v[0]));
  const maxX = Math.max(...allVertices.map((v) => v[0]));
  const minNorth = Math.min(...allVertices.map((v) => -v[2]));
  const maxNorth = Math.max(...allVertices.map((v) => -v[2]));
  const terrainBuckets = new Map<string, Triangle[]>();
  const bucketSize = 16;
  const key = (x: number, z: number) =>
    `${Math.floor(x / bucketSize)}:${Math.floor(z / bucketSize)}`;
  let tiles = 0;
  // Closed footprint bounding box includes EVERY touched tile, even if only a
  // miter crosses a tile boundary. Extra tiles are harmless; no centreline cull.
  for (
    let iy = Math.ceil(minNorth / TERRAIN_TILE_SIZE_M) - 1;
    iy <= Math.floor(maxNorth / TERRAIN_TILE_SIZE_M);
    iy++
  ) {
    for (
      let ix = Math.ceil(minX / TERRAIN_TILE_SIZE_M) - 1;
      ix <= Math.floor(maxX / TERRAIN_TILE_SIZE_M);
      ix++
    ) {
      const mesh = buildRefinedTerrainTileMesh(
        { coord: { ix, iy }, heightsDm: new Int16Array(TERRAIN_GRID_SIZE ** 2).fill(10000) },
        { points, ...carve },
        refine,
      );
      tiles++;
      for (const triangle of triangles(mesh)) {
        const [west, east] = bounds(triangle, 0);
        const [south, north] = bounds(triangle, 2);
        for (let bx = Math.floor(west / bucketSize); bx <= Math.floor(east / bucketSize); bx++) {
          for (
            let bz = Math.floor(south / bucketSize);
            bz <= Math.floor(north / bucketSize);
            bz++
          ) {
            const bucketKey = `${bx}:${bz}`;
            const bucket = terrainBuckets.get(bucketKey) ?? [];
            bucket.push(triangle);
            terrainBuckets.set(bucketKey, bucket);
          }
        }
      }
    }
  }
  let minimum = Infinity;
  let worst = { x: 0, z: 0, roadM: 0, terrainM: 0 };
  let samples = 0;
  function sample(triangle: Triangle, x: number, z: number): void {
    const roadM = heightAt(triangle, x, z);
    if (roadM === undefined) return;
    const candidates = terrainBuckets.get(key(x, z)) ?? [];
    const heights = candidates.flatMap((candidate) => {
      const height = heightAt(candidate, x, z);
      return height === undefined ? [] : [height];
    });
    if (heights.length === 0) throw new Error(`No terrain under ribbon at ${x}, ${z}`);
    const terrainM = Math.max(...heights);
    if (roadM - terrainM < minimum) {
      minimum = roadM - terrainM;
      worst = { x, z, roadM, terrainM };
    }
    samples++;
  }
  for (const triangle of ribbon) {
    const [west, east] = bounds(triangle, 0);
    const [south, north] = bounds(triangle, 2);
    const before = samples;
    for (let x = Math.ceil(west / step) * step; x <= east; x += step) {
      for (let z = Math.ceil(south / step) * step; z <= north; z += step) sample(triangle, x, z);
    }
    // Include non-grid footprint corners and a guaranteed interior sample too.
    for (const v of triangle) sample(triangle, v[0], v[2]);
    sample(
      triangle,
      (triangle[0][0] + triangle[1][0] + triangle[2][0]) / 3,
      (triangle[0][2] + triangle[1][2] + triangle[2][2]) / 3,
    );
    expect(samples).toBeGreaterThan(before);
  }
  return { minimum, worst, samples, tiles };
}

const cases: { name: string; points: RoutePointLike[] }[] = [
  {
    name: '(a) adversarial descending left turn at world (256, -260)',
    points: [
      { x: 156, y: 258, elevM: 1000, distM: 0 },
      { x: 256, y: 258, elevM: 990, distM: 100 },
      { x: 169.39746, y: 308, elevM: 980, distM: 200 },
    ],
  },
  {
    name: '(b) opposite-direction descent followed by a left turn',
    points: [
      { x: 169.39746, y: 208, elevM: 1000, distM: 0 },
      { x: 256, y: 258, elevM: 990, distM: 100 },
      { x: 156, y: 258, elevM: 980, distM: 200 },
    ],
  },
  {
    // Control: expected to pass before the corner-clearance repair. Crosses x=512.
    name: '(c) straight 12% descent across a terrain tile boundary (passing control)',
    points: [
      { x: 456, y: 258, elevM: 1000, distM: 0 },
      { x: 556, y: 258, elevM: 988, distM: 100 },
      { x: 656, y: 258, elevM: 976, distM: 200 },
    ],
  },
];

describe('terrain clearance beneath the actual road ribbon triangles', () => {
  it.each(cases)('$name', ({ points }) => {
    const measured = measureClearance(points);
    expect(measured.samples).toBeGreaterThan(1000);
    expect(measured.minimum, JSON.stringify(measured)).toBeGreaterThanOrEqual(minimumClearanceM);
  });
});
