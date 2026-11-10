import { describe, expect, it } from 'vitest';

import type { TerrainTile, TileCoord } from '../terrain/tiles.ts';
import type { MeshData } from './road-ribbon.ts';
import { buildTerrainTileMesh } from './terrain-mesh.ts';
import type { RoadCarveOptions } from './terrain-mesh.ts';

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
    halfWidthM: 3,
    shoulderM: 5,
    blendM: 30,
    sinkM: 0.3,
  };
}

function valueAt(values: Float32Array | Uint32Array, index: number): number {
  const value = values[index];
  if (value === undefined) throw new Error(`Missing mesh component at ${index}`);
  expect(Number.isFinite(value)).toBe(true);
  return value;
}

function vertex(mesh: MeshData, col: number, row: number): [number, number, number] {
  const offset = (row * 33 + col) * 3;
  return [
    valueAt(mesh.positions, offset),
    valueAt(mesh.positions, offset + 1),
    valueAt(mesh.positions, offset + 2),
  ];
}

function absoluteVertex(mesh: MeshData, col: number, row: number): [number, number, number] {
  const [x, y, z] = vertex(mesh, col, row);
  return [mesh.anchor.x + x, mesh.anchor.y + y, mesh.anchor.z + z];
}

// Independent triangle cross product, including index bounds and nondegenerate winding.
function expectUpwardTriangles(mesh: MeshData): void {
  expect(mesh.indices.length).toBeGreaterThan(0);
  expect(mesh.indices.length % 3).toBe(0);
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const corners = [0, 1, 2].map((offset) => {
      const index = valueAt(mesh.indices, i + offset);
      expect(index).toBeLessThan(1089);
      return vertex(mesh, index % 33, Math.floor(index / 33));
    });
    const [a, b, c] = corners;
    if (a === undefined || b === undefined || c === undefined) {
      throw new Error('Missing triangle vertex');
    }
    expect((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])).toBeGreaterThan(0);
  }
}

function expectNormal(mesh: MeshData, col: number, row: number, dx: number, dn: number): void {
  const offset = (row * 33 + col) * 3;
  const x = valueAt(mesh.normals, offset);
  const y = valueAt(mesh.normals, offset + 1);
  const z = valueAt(mesh.normals, offset + 2);
  const length = Math.hypot(dx, 1, dn);
  expect(Math.abs(x - -dx / length)).toBeLessThanOrEqual(1e-5);
  expect(Math.abs(y - 1 / length)).toBeLessThanOrEqual(1e-5);
  expect(Math.abs(z - dn / length)).toBeLessThanOrEqual(1e-5);
  expect(Math.abs(Math.hypot(x, y, z) - 1)).toBeLessThanOrEqual(1e-5);
  expect(y).toBeGreaterThan(0);
}

describe('buildTerrainTileMesh', () => {
  it('emits the entire flat 33x33 grid in row-major order with upward triangles and normals', () => {
    const mesh = buildTerrainTileMesh(makeTile());
    expect(mesh.positions).toBeInstanceOf(Float32Array);
    expect(mesh.normals).toBeInstanceOf(Float32Array);
    expect(mesh.uvs).toBeInstanceOf(Float32Array);
    expect(mesh.indices).toBeInstanceOf(Uint32Array);
    expect(mesh.positions).toHaveLength(1089 * 3);
    expect(mesh.normals).toHaveLength(1089 * 3);
    expect(mesh.indices).toHaveLength(6144);
    for (let row = 0; row < 33; row += 1) {
      for (let col = 0; col < 33; col += 1) {
        // Numeric comparisons allow either signed representation of zero.
        const [x, h, z] = vertex(mesh, col, row);
        expect(x).toBeCloseTo(col * 16, 9);
        expect(h).toBe(1000);
        expect(z).toBeCloseTo(-row * 16, 9);
        expectNormal(mesh, col, row, 0, 0);
      }
    }
    expectUpwardTriangles(mesh);
  });

  it('anchors tile (2,-1) at (1024,0,512), keeping both corner vertices relative', () => {
    const mesh = buildTerrainTileMesh(makeTile(() => 12345, { ix: 2, iy: -1 }));
    expect(mesh.anchor).toEqual({ x: 1024, y: 0, z: 512 });
    for (const [col, row, expectedX, expectedZ] of [
      [0, 0, 0, 0],
      [32, 32, 512, -512],
    ] as const) {
      const [x, h, z] = vertex(mesh, col, row);
      expect(x).toBeCloseTo(expectedX, 9);
      expect(h).toBeCloseTo(1234.5, 4);
      expect(z).toBeCloseTo(expectedZ, 9);
    }
  });

  it.each(['east', 'north'] as const)(
    'uses a unit normal with the correct sign on the %s slope',
    (axis) => {
      const mesh = buildTerrainTileMesh(
        makeTile((col, row) => 10000 + 10 * (axis === 'east' ? col : row)),
      );
      expect(mesh.normals).toHaveLength(1089 * 3);
      for (let row = 0; row < 33; row += 1) {
        for (let col = 0; col < 33; col += 1) {
          expectNormal(mesh, col, row, axis === 'east' ? 1 / 16 : 0, axis === 'north' ? 1 / 16 : 0);
          const offset = (row * 33 + col) * 3;
          if (axis === 'east') expect(valueAt(mesh.normals, offset)).toBeLessThan(0);
          else expect(valueAt(mesh.normals, offset + 2)).toBeGreaterThan(0);
        }
      }
    },
  );

  it('uses central height differences inside and one-sided differences at all four edges', () => {
    // Exact decimetre samples: h=1000+col²+row², within Int16 even at (32,32).
    const mesh = buildTerrainTileMesh(makeTile((col, row) => 10000 + 10 * (col * col + row * row)));
    const slopes = [
      [0, 1 / 16],
      [1, 2 / 16],
      [16, 32 / 16],
      [31, 62 / 16],
      [32, 63 / 16],
    ] as const;
    for (const [col, dx] of slopes) {
      for (const [row, dn] of slopes) expectNormal(mesh, col, row, dx, dn);
    }
  });

  it('carves to 989.7 m, blends with smoothstep and preserves heights beyond the blend', () => {
    const mesh = buildTerrainTileMesh(makeTile(), carveAt());
    // d=16: t=(16-8)/30, smoothstep=592/3375; d=32: t=0.8, smoothstep=0.896.
    const expectedRows = [
      [13, 1000],
      [14, 998.9288],
      [15, 991.5066963],
      [16, 989.7],
      [17, 991.5066963],
      [18, 998.9288],
      [19, 1000],
    ] as const;
    for (let col = 0; col < 33; col += 1) {
      for (const [row, height] of expectedRows) {
        expect(Math.abs(vertex(mesh, col, row)[1] - height)).toBeLessThanOrEqual(1e-4);
      }
      const core = vertex(mesh, col, 16)[1];
      const near = vertex(mesh, col, 17)[1];
      const far = vertex(mesh, col, 18)[1];
      expect(core).toBeLessThan(near);
      expect(near).toBeLessThan(far);
      expect(far).toBeLessThan(1000);
    }
    expect(mesh.positions).toHaveLength(1089 * 3);
    for (let i = 1; i < mesh.positions.length; i += 3) {
      const h = valueAt(mesh.positions, i);
      expect(h).toBeGreaterThanOrEqual(989.7 - 1e-4);
      expect(h).toBeLessThanOrEqual(1000);
    }
  });

  it('interpolates road elevation at the horizontal projection, rather than picking an endpoint', () => {
    const carve = carveAt();
    carve.points = [
      { x: -256, y: 256, elevM: 980, distM: 0 },
      { x: 768, y: 256, elevM: 1000, distM: 1024 },
    ];
    const mesh = buildTerrainTileMesh(makeTile(), carve);
    for (const [col, expected] of [
      [0, 984.7],
      [16, 989.7],
      [32, 994.7],
    ] as const) {
      expect(Math.abs(vertex(mesh, col, 16)[1] - expected)).toBeLessThanOrEqual(1e-4);
    }
  });

  it('carves row zero even when the route is outside the tile at y=-6', () => {
    const mesh = buildTerrainTileMesh(makeTile(), carveAt(-6));
    for (let col = 0; col < 33; col += 1) {
      expect(Math.abs(vertex(mesh, col, 0)[1] - 989.7)).toBeLessThanOrEqual(1e-4);
      expect(vertex(mesh, col, 2)[1]).toBe(1000); // d=38, exactly the outer blend boundary.
    }
  });

  it('matches every absolute vertex of the carved shared edge of adjacent tiles', () => {
    const carve = carveAt();
    const left = buildTerrainTileMesh(makeTile(), carve);
    const right = buildTerrainTileMesh(
      makeTile(() => 10000, { ix: 1, iy: 0 }),
      carve,
    );
    for (let row = 0; row < 33; row += 1) {
      const a = absoluteVertex(left, 32, row);
      const b = absoluteVertex(right, 0, row);
      for (const axis of [0, 1, 2] as const) {
        expect(Math.abs(a[axis] - b[axis])).toBeLessThanOrEqual(1e-4);
      }
      expect(a[0]).toBe(512);
      expect(a[2]).toBeCloseTo(-row * 16, 9);
    }
    expect(Math.abs(absoluteVertex(right, 0, 16)[1] - 989.7)).toBeLessThanOrEqual(1e-4);
  });

  it('rejects a truncated grid of 1088 heights', () => {
    expect(() =>
      buildTerrainTileMesh({ coord: { ix: 0, iy: 0 }, heightsDm: new Int16Array(1088) }),
    ).toThrow(RangeError);
  });

  it.each(['halfWidthM', 'shoulderM', 'blendM', 'sinkM'] as const)('rejects negative %s', (key) => {
    expect(() => buildTerrainTileMesh(makeTile(), { ...carveAt(), [key]: -1 })).toThrow(RangeError);
  });
});
