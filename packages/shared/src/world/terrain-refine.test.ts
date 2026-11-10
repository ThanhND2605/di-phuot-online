import { describe, expect, it } from 'vitest';

import type { TerrainTile, TileCoord } from '../terrain/tiles.ts';
import type { MeshData } from './road-ribbon.ts';
import { buildTerrainTileMesh } from './terrain-mesh.ts';
import type { RoadCarveOptions } from './terrain-mesh.ts';
import { buildRefinedTerrainTileMesh } from './terrain-refine.ts';
import type { RefineOptions } from './terrain-refine.ts';

type Vertex = [number, number, number];
type Triangle = [Vertex, Vertex, Vertex];

const refine: RefineOptions = { refineRadiusM: 64, maxDepth: 2 };

function makeTile(
  heightDm: (col: number, row: number) => number = () => 10000,
  coord: TileCoord = { ix: 0, iy: 0 },
): TerrainTile {
  return {
    coord,
    heightsDm: Int16Array.from({ length: 1089 }, (_, i) => heightDm(i % 33, Math.floor(i / 33))),
  };
}

function carveAt(y = 256): RoadCarveOptions {
  return {
    points: [
      { x: -256, y, elevM: 990, distM: 0 },
      { x: 1280, y, elevM: 990, distM: 1536 },
    ],
    halfWidthM: 3.5,
    shoulderM: 4,
    blendM: 24,
    sinkM: 0.3,
  };
}

function valueAt(values: Float32Array | Uint32Array, index: number): number {
  const value = values[index];
  if (value === undefined || !Number.isFinite(value)) {
    throw new Error(`Missing or nonfinite mesh component at ${index}`);
  }
  return value;
}

function vertex(mesh: MeshData, index: number): Vertex {
  return [
    valueAt(mesh.positions, index * 3),
    valueAt(mesh.positions, index * 3 + 1),
    valueAt(mesh.positions, index * 3 + 2),
  ];
}

function vertices(mesh: MeshData): Vertex[] {
  expect(mesh.positions.length % 3).toBe(0);
  return Array.from({ length: mesh.positions.length / 3 }, (_, index) => vertex(mesh, index));
}

function triangle(mesh: MeshData, offset: number): Triangle {
  return [0, 1, 2].map((corner) => {
    const index = valueAt(mesh.indices, offset + corner);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(index).toBeLessThan(mesh.positions.length / 3);
    return vertex(mesh, index);
  }) as Triangle;
}

function horizontalLength(a: Vertex, b: Vertex): number {
  return Math.hypot(b[0] - a[0], b[2] - a[2]);
}

function longestEdge([a, b, c]: Triangle): number {
  return Math.max(horizontalLength(a, b), horizontalLength(b, c), horizontalLength(c, a));
}

// Independent oracle in metres. h(16) = 992.660765697338 for these parameters.
function expectedHeight(distance: number, original = 1000): number {
  if (distance <= 7.5) return 989.7;
  if (distance >= 31.5) return original;
  const fraction = (distance - 7.5) / 24;
  const smooth = 3 * fraction ** 2 - 2 * fraction ** 3;
  return 989.7 * (1 - smooth) + original * smooth;
}

function expectHeight(actual: number, expected: number): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1e-4);
}

function cross([a, b, c]: Triangle): Vertex {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
  return [
    ab[1] * ac[2] - ab[2] * ac[1],
    ab[2] * ac[0] - ab[0] * ac[2],
    ab[0] * ac[1] - ab[1] * ac[0],
  ];
}

function sharedEdge(mesh: MeshData): Vertex[] {
  return vertices(mesh)
    .map(([x, y, z]): Vertex => [x + mesh.anchor.x, y + mesh.anchor.y, z + mesh.anchor.z])
    .filter(([x]) => x === 512)
    .sort((a, b) => a[2] - b[2]);
}

describe('buildRefinedTerrainTileMesh', () => {
  it('matches every base position and index when the route is over 2 km away', () => {
    const tile = makeTile((col, row) => 10000 + col * row, { ix: 2, iy: -1 });
    const carve = carveAt(4096);
    const mesh = buildRefinedTerrainTileMesh(tile, carve, refine);
    const base = buildTerrainTileMesh(tile, carve);
    expect(mesh.anchor).toEqual(base.anchor);
    expect(mesh.positions).toEqual(base.positions);
    expect(mesh.indices).toEqual(base.indices);
  });

  it('refines near-road triangles twice and retains coarse triangles beyond the corridor', () => {
    const mesh = buildRefinedTerrainTileMesh(makeTile(), carveAt(), refine);
    let nearCount = 0;
    let farCount = 0;
    for (let offset = 0; offset < mesh.indices.length; offset += 3) {
      const corners = triangle(mesh, offset);
      const distance = Math.abs(-(corners[0][2] + corners[1][2] + corners[2][2]) / 3 - 256);
      if (distance < 16) {
        expect(longestEdge(corners)).toBeLessThanOrEqual(4 * Math.SQRT2 + 1e-6);
        nearCount += 1;
      }
      if (distance > 64 + 16) {
        // A coarse cell has two 16 m legs and a 16√2 m diagonal.
        const [a, b, c] = corners;
        const lengths = [horizontalLength(a, b), horizontalLength(b, c), horizontalLength(c, a)];
        expect(lengths.sort((x, y) => x - y)).toEqual([16, 16, 16 * Math.SQRT2]);
        farCount += 1;
      }
    }
    expect(nearCount).toBeGreaterThan(0);
    expect(farCount).toBeGreaterThan(0);
  });

  it('carves every original and inserted vertex exactly once from the raw flat height', () => {
    const mesh = buildRefinedTerrainTileMesh(makeTile(), carveAt(), refine);
    const all = vertices(mesh);
    expect(all.length).toBeGreaterThan(1089);
    for (const [, height, z] of all) expectHeight(height, expectedHeight(Math.abs(-z - 256)));
    for (let row = 0; row < 33; row += 1) {
      for (let col = 0; col < 33; col += 1) {
        const original = all.find(([x, , z]) => x === col * 16 && z === -row * 16);
        expect(original).toBeDefined();
        if (original === undefined) throw new Error('Original grid vertex was removed');
        expectHeight(original[1], expectedHeight(Math.abs(row * 16 - 256)));
      }
    }
    const row15 = all.filter(([, , z]) => z === -240);
    expect(row15.length).toBeGreaterThanOrEqual(33);
    for (const [, height] of row15) expectHeight(height, 992.660765697338);
  });

  it('interpolates raw heights inside the original triangles before carving inserted vertices', () => {
    const mesh = buildRefinedTerrainTileMesh(
      makeTile((col, row) => 10000 + 10 * col * row),
      carveAt(),
      refine,
    );
    let inserted = 0;
    for (const [x, height, z] of vertices(mesh)) {
      const col = Math.min(31, Math.floor(x / 16));
      const row = Math.min(31, Math.floor(-z / 16));
      const u = x / 16 - col;
      const v = -z / 16 - row;
      // The SW-SE-NW / SE-NE-NW diagonal gives this piecewise affine surface.
      const raw = 1000 + col * row + row * u + col * v + Math.max(0, u + v - 1);
      expectHeight(height, expectedHeight(Math.abs(-z - 256), raw));
      if (x % 16 !== 0 || z % 16 !== 0) inserted += 1;
    }
    expect(inserted).toBeGreaterThan(0);
  });

  it('keeps every T-junction on an unrefined triangle edge at its linearly interpolated height', () => {
    const mesh = buildRefinedTerrainTileMesh(makeTile(), carveAt(), refine);
    const all = vertices(mesh);
    let junctions = 0;
    const visited = new Set<string>();
    for (let offset = 0; offset < mesh.indices.length; offset += 3) {
      const corners = triangle(mesh, offset);
      if (Math.abs(longestEdge(corners) - 16 * Math.SQRT2) > 1e-6) continue;
      const [a, b, c] = corners;
      for (const [start, end] of [
        [a, b],
        [b, c],
        [c, a],
      ] as const) {
        const key = [JSON.stringify(start), JSON.stringify(end)].sort().join('|');
        if (visited.has(key)) continue;
        visited.add(key);
        const dx = end[0] - start[0];
        const dz = end[2] - start[2];
        const squaredLength = dx * dx + dz * dz;
        // Exhaustive edge × vertex oracle, projecting in the horizontal plane.
        for (const point of all) {
          const t = ((point[0] - start[0]) * dx + (point[2] - start[2]) * dz) / squaredLength;
          if (t <= 0 || t >= 1) continue;
          if (
            Math.abs(point[0] - start[0] - t * dx) > 1e-6 ||
            Math.abs(point[2] - start[2] - t * dz) > 1e-6
          )
            continue;
          expectHeight(point[1], start[1] + t * (end[1] - start[1]));
          junctions += 1;
        }
      }
    }
    expect(junctions).toBeGreaterThan(0);
  });

  it('matches the complete absolute shared-edge vertex sets for a diagonal road', () => {
    // Centroid-only subdivision gives different edge samples on the two tiles here.
    // The shared-edge contract therefore also requires synchronizing boundary samples.
    const carve = carveAt();
    carve.points = [
      { x: -256, y: -512, elevM: 990, distM: 0 },
      { x: 1280, y: 1024, elevM: 990, distM: 1536 * Math.SQRT2 },
    ];
    const left = buildRefinedTerrainTileMesh(makeTile(), carve, refine);
    const right = buildRefinedTerrainTileMesh(
      makeTile(() => 10000, { ix: 1, iy: 0 }),
      carve,
      refine,
    );
    expect(left.anchor).toEqual({ x: 0, y: 0, z: -0 });
    expect(right.anchor).toEqual({ x: 512, y: 0, z: -0 });
    const a = sharedEdge(left);
    const b = sharedEdge(right);
    expect(a.length).toBeGreaterThan(33);
    expect(a.map(([x, , z]) => [x, z])).toEqual(b.map(([x, , z]) => [x, z]));
    for (let i = 0; i < a.length; i += 1) {
      const first = a[i];
      const second = b[i];
      if (first === undefined || second === undefined) throw new Error('Missing seam vertex');
      expectHeight(first[1], second[1]);
    }
  });

  it('has upward triangles, valid indices, shared vertices and averaged unit upward normals', () => {
    const mesh = buildRefinedTerrainTileMesh(makeTile(), carveAt(), refine);
    const all = vertices(mesh);
    expect(mesh.positions).toBeInstanceOf(Float32Array);
    expect(mesh.indices).toBeInstanceOf(Uint32Array);
    expect(mesh.normals).toBeInstanceOf(Float32Array);
    expect(mesh.normals.length).toBe(mesh.positions.length);
    expect(mesh.indices.length).toBeGreaterThan(0);
    expect(mesh.indices.length % 3).toBe(0);
    expect(new Set(all.map(([x, , z]) => `${x}:${z}`)).size).toBe(all.length);
    const sums = new Float64Array(mesh.positions.length);
    for (let offset = 0; offset < mesh.indices.length; offset += 3) {
      const normal = cross(triangle(mesh, offset));
      expect(normal[1]).toBeGreaterThan(0);
      // Area-weighted average of adjacent face normals, as in computeVertexNormals.
      for (const corner of [0, 1, 2]) {
        const index = valueAt(mesh.indices, offset + corner);
        for (const axis of [0, 1, 2] as const) {
          const component = index * 3 + axis;
          sums[component] = (sums[component] ?? 0) + normal[axis];
        }
      }
    }
    for (let index = 0; index < all.length; index += 1) {
      const offset = index * 3;
      const sum = [sums[offset] ?? 0, sums[offset + 1] ?? 0, sums[offset + 2] ?? 0] as const;
      const length = Math.hypot(...sum);
      expect(length).toBeGreaterThan(0);
      const normal = [0, 1, 2].map((axis) => valueAt(mesh.normals, offset + axis));
      expect(Math.abs(Math.hypot(...normal) - 1)).toBeLessThanOrEqual(1e-5);
      expect(valueAt(mesh.normals, offset + 1)).toBeGreaterThan(0);
      for (const axis of [0, 1, 2] as const) {
        expect(
          Math.abs(valueAt(mesh.normals, offset + axis) - sum[axis] / length),
        ).toBeLessThanOrEqual(1e-5);
      }
    }
  });

  it('keeps 2048 triangles and matches the once-carved base grid at maxDepth zero', () => {
    const tile = makeTile();
    const carve = carveAt();
    const mesh = buildRefinedTerrainTileMesh(tile, carve, { ...refine, maxDepth: 0 });
    const base = buildTerrainTileMesh(tile, carve);
    expect(mesh.indices.length / 3).toBe(2048);
    expect(mesh.positions).toEqual(base.positions);
    expect(mesh.indices).toEqual(base.indices);
    for (const [, height, z] of vertices(mesh)) {
      expectHeight(height, expectedHeight(Math.abs(-z - 256)));
    }
  });

  it.each([
    { refineRadiusM: -1, maxDepth: 2 },
    { refineRadiusM: 64, maxDepth: -1 },
    { refineRadiusM: 64, maxDepth: 1.5 },
    { refineRadiusM: 64, maxDepth: 5 },
  ])('rejects invalid refinement options %j with RangeError', (invalid) => {
    expect(() => buildRefinedTerrainTileMesh(makeTile(), carveAt(), invalid)).toThrow(RangeError);
    // A valid control prevents an unconditional RangeError stub from passing validation tests.
    const control = buildRefinedTerrainTileMesh(makeTile(), carveAt(), refine);
    expect(control.indices.length).toBeGreaterThan(0);
  });
});
