import { describe, expect, it } from 'vitest';

import { buildRoadRibbon } from './road-ribbon.ts';
import type { MeshData } from './road-ribbon.ts';
import type { RoutePointLike } from './route-sampling.ts';

const options = { halfWidthM: 3.5, liftM: 0.2 };

function valueAt(values: Float32Array | Uint32Array, index: number): number {
  const value = values[index];
  if (value === undefined) throw new Error(`Missing mesh component ${index}`);
  expect(Number.isFinite(value)).toBe(true);
  return value;
}

function vertex(mesh: MeshData, index: number): [number, number, number] {
  return [
    valueAt(mesh.positions, index * 3),
    valueAt(mesh.positions, index * 3 + 1),
    valueAt(mesh.positions, index * 3 + 2),
  ];
}

function expectUpward(mesh: MeshData): void {
  expect(mesh.indices.length).toBeGreaterThan(0);
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const a = vertex(mesh, valueAt(mesh.indices, i));
    const b = vertex(mesh, valueAt(mesh.indices, i + 1));
    const c = vertex(mesh, valueAt(mesh.indices, i + 2));
    const crossY = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    expect(crossY).toBeGreaterThan(0);
  }
}

function expectSeam(before: MeshData, after: MeshData): void {
  const lastPair = before.positions.length / 3 - 2;
  const beforeAnchor = [before.anchor.x, before.anchor.y, before.anchor.z] as const;
  const afterAnchor = [after.anchor.x, after.anchor.y, after.anchor.z] as const;
  for (const side of [0, 1]) {
    const a = vertex(before, lastPair + side);
    const b = vertex(after, side);
    for (const axis of [0, 1, 2] as const) {
      expect(
        Math.abs(a[axis] + beforeAnchor[axis] - b[axis] - afterAnchor[axis]),
      ).toBeLessThanOrEqual(1e-3);
    }
  }
}

describe('road ribbon folds', () => {
  it.each([500.3, 499.9])(
    'keeps a 60 degree corner at d=%s upright on both sides of the seam',
    (corner) => {
      // A 120 degree heading change gives a sharp 60 degree interior angle.
      const points: RoutePointLike[] = [
        { x: 0, y: 0, elevM: 100, distM: 0 },
        { x: 0, y: corner, elevM: 100, distM: corner },
        {
          x: ((1000 - corner) * Math.sqrt(3)) / 2,
          y: corner - (1000 - corner) / 2,
          elevM: 100,
          distM: 1000,
        },
      ];
      const before = buildRoadRibbon(points, 0, 500, options);
      const after = buildRoadRibbon(points, 500, 1000, options);
      expectUpward(before);
      expectUpward(after);
      expectSeam(before, after);
    },
  );

  it('reconnects the shared pair on a retraced 180 degree turn near km 48.3773', () => {
    // Source: packages/content/routes/ha-giang.json, consecutive points around
    // distM=48363.2. The first and third XY positions coincide: an exact retrace.
    const points: RoutePointLike[] = [
      { x: 1301.8, y: 26710, elevM: 877.3, distM: 48320.8 },
      { x: 1338.6, y: 26688.9, elevM: 877.7, distM: 48363.2 },
      { x: 1301.8, y: 26710, elevM: 877.3, distM: 48405.5 },
      { x: 1265.1, y: 26731, elevM: 877.2, distM: 48447.9 },
    ];
    const mesh = buildRoadRibbon(points, 48320.8, 48447.9, options);
    expectUpward(mesh);
    // Both outgoing triangles must join matching geometric sides of the shared
    // pair, rather than merely reversing the winding of one crossed triangle.
    expect(Array.from(mesh.indices.slice(6, 12))).toEqual([3, 2, 4, 2, 5, 4]);
    const before = buildRoadRibbon(points, 48320.8, 48377.3, options);
    const after = buildRoadRibbon(points, 48377.3, 48447.9, options);
    expectUpward(before);
    expectUpward(after);
    expectSeam(before, after);
  });
});
