import { describe, expect, it } from 'vitest';

import { cumulativeDistances } from '../geo/polyline.ts';
import { buildRoadRibbon } from './road-ribbon.ts';
import type { MeshData } from './road-ribbon.ts';
import type { RoutePointLike } from './route-sampling.ts';

const options = { halfWidthM: 3, liftM: 0.2 };

function northRoute(step = 100, x = 0, slope = 0): RoutePointLike[] {
  const distances = Array.from({ length: Math.ceil(1000 / step) }, (_, i) => i * step);
  distances.push(1000);
  return distances.map((distM) => ({ x, y: distM, elevM: 100 + slope * distM, distM }));
}

function valueAt(values: Float32Array | Uint32Array, index: number): number {
  const value = values[index];
  if (value === undefined) throw new Error(`Missing mesh component at ${index}`);
  expect(Number.isFinite(value)).toBe(true);
  return value;
}

function vertex(mesh: MeshData, index: number): [number, number, number] {
  return [0, 1, 2].map((axis) => valueAt(mesh.positions, index * 3 + axis)) as [
    number,
    number,
    number,
  ];
}

function absoluteVertex(mesh: MeshData, index: number): [number, number, number] {
  const [x, y, z] = vertex(mesh, index);
  return [mesh.anchor.x + x, mesh.anchor.y + y, mesh.anchor.z + z];
}

function expectNear(
  actual: readonly number[],
  expected: readonly number[],
  tolerance: number,
): void {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, index) => {
    const component = actual[index];
    if (component === undefined) throw new Error('Missing vector component');
    expect(Math.abs(component - value)).toBeLessThanOrEqual(tolerance);
  });
}

// Independent cross-product oracle: (b-a) x (c-a), Y component.
function expectUpwardTriangles(mesh: MeshData): void {
  expect(mesh.indices.length).toBeGreaterThan(0);
  expect(mesh.indices.length % 3).toBe(0);
  const count = mesh.positions.length / 3;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const indices = [0, 1, 2].map((offset) => valueAt(mesh.indices, i + offset));
    for (const index of indices) {
      expect(index).toBeLessThan(count);
    }
    const [a, b, c] = indices.map((index) => vertex(mesh, index));
    if (a === undefined || b === undefined || c === undefined) {
      throw new Error('Missing triangle vertex');
    }
    const crossY = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    expect(crossY).toBeGreaterThan(0);
  }
}

describe('buildRoadRibbon', () => {
  it('emits six left/right pairs for [0,500], excluding duplicate boundary points', () => {
    const mesh = buildRoadRibbon(northRoute(), 0, 500, options);
    expect(mesh.positions).toBeInstanceOf(Float32Array);
    expect(mesh.normals).toBeInstanceOf(Float32Array);
    expect(mesh.uvs).toBeInstanceOf(Float32Array);
    expect(mesh.indices).toBeInstanceOf(Uint32Array);
    expect(mesh.positions).toHaveLength(12 * 3);
    expect(mesh.normals).toHaveLength(12 * 3);
    expect(mesh.uvs).toHaveLength(12 * 2);
    expect(mesh.indices).toHaveLength(5 * 6);
    expectNear([mesh.anchor.x, mesh.anchor.y, mesh.anchor.z], [0, 100.2, 0], 1e-9);
    for (let pair = 0; pair < 6; pair += 1) {
      expectNear(vertex(mesh, 2 * pair), [-3, 0, -100 * pair], 1e-6);
      expectNear(vertex(mesh, 2 * pair + 1), [3, 0, -100 * pair], 1e-6);
    }
    expectUpwardTriangles(mesh);
  });

  it.each([100, 70])('matches absolute chunk seams with route spacing %s m', (step) => {
    const points = northRoute(step, 0, 0.1);
    const first = buildRoadRibbon(points, 0, 500, options);
    const second = buildRoadRibbon(points, 500, 1000, options);
    const lastPair = first.positions.length / 3 - 2;
    expectNear(absoluteVertex(first, lastPair), [-3, 150.2, -500], 1e-3);
    expectNear(absoluteVertex(first, lastPair + 1), [3, 150.2, -500], 1e-3);
    expectNear(absoluteVertex(first, lastPair), absoluteVertex(second, 0), 1e-3);
    expectNear(absoluteVertex(first, lastPair + 1), absoluteVertex(second, 1), 1e-3);
  });

  it('uses a 90 degree miter of 3 sqrt(2), with left/right on the correct sides', () => {
    const points = [
      { x: 0, y: 0, elevM: 100, distM: 0 },
      { x: 0, y: 100, elevM: 100, distM: 100 },
      { x: 100, y: 100, elevM: 100, distM: 200 },
    ];
    const mesh = buildRoadRibbon(points, 0, 200, options);
    expect(mesh.positions).toHaveLength(6 * 3);
    expectNear(vertex(mesh, 2), [-3, 0, -103], 1e-3);
    expectNear(vertex(mesh, 3), [3, 0, -97], 1e-3);
    for (const index of [2, 3]) {
      const [x, , z] = vertex(mesh, index);
      expect(Math.abs(Math.hypot(x, z + 100) - 3 * Math.SQRT2)).toBeLessThanOrEqual(1e-3);
    }
    // A corner exactly at a chunk boundary must use the full route's adjacent segments.
    const before = buildRoadRibbon(points, 0, 100, options);
    const after = buildRoadRibbon(points, 100, 200, options);
    expectNear(absoluteVertex(before, 2), absoluteVertex(mesh, 2), 1e-3);
    expectNear(absoluteVertex(before, 3), absoluteVertex(after, 1), 1e-3);
    expectNear(absoluteVertex(after, 0), absoluteVertex(mesh, 2), 1e-3);
  });

  it.each([undefined, 1.25])('caps a 180 degree turn with maxMiterScale=%s', (maxMiterScale) => {
    const mesh = buildRoadRibbon(
      [
        { x: 0, y: 0, elevM: 100, distM: 0 },
        { x: 0, y: 100, elevM: 100, distM: 100 },
        { x: 0, y: 0, elevM: 100, distM: 200 },
      ],
      0,
      200,
      { ...options, maxMiterScale },
    );
    expect(mesh.positions).toHaveLength(18);
    for (const index of [2, 3]) {
      const [x, y, z] = vertex(mesh, index);
      expect(y).toBe(0);
      expect(Math.hypot(x, z + 100)).toBeLessThanOrEqual((maxMiterScale ?? 2) * 3 + 1e-6);
    }
  });

  it('winds every sinusoidal-route triangle upward and emits unit upward normals', () => {
    const xy = Array.from({ length: 51 }, (_, i) => ({ x: 5 * Math.sin(i / 5), y: i * 20 }));
    const distances = cumulativeDistances(xy);
    const points = xy.map((point, i) => {
      const distM = distances[i];
      if (distM === undefined) throw new Error('Missing fixture distance');
      return { ...point, elevM: 100, distM };
    });
    const length = distances.at(-1);
    if (length === undefined) throw new Error('Empty fixture');
    const mesh = buildRoadRibbon(points, 0, length, options);
    expect(mesh.positions).toHaveLength(102 * 3);
    expect(mesh.indices).toHaveLength(50 * 6);
    expectUpwardTriangles(mesh);
    expect(mesh.normals.length).toBe(mesh.positions.length);
    for (let i = 0; i < mesh.normals.length; i += 3) {
      const x = valueAt(mesh.normals, i);
      const y = valueAt(mesh.normals, i + 1);
      const z = valueAt(mesh.normals, i + 2);
      expect(Math.abs(Math.hypot(x, y, z) - 1)).toBeLessThanOrEqual(1e-5);
      expect(y).toBeGreaterThan(0.9);
    }
  });

  it('interpolates endpoint elevation on a slope at d=500', () => {
    const mesh = buildRoadRibbon(
      [
        { x: 0, y: 0, elevM: 100, distM: 0 },
        { x: 0, y: 1000, elevM: 200, distM: 1000 },
      ],
      0,
      500,
      options,
    );
    expect(mesh.positions).toHaveLength(12);
    const left = absoluteVertex(mesh, 2);
    const right = absoluteVertex(mesh, 3);
    expectNear(left, [-3, 150.2, -500], 1e-4);
    expectNear(right, [3, 150.2, -500], 1e-4);
  });

  it('keeps coordinates small for a route 80 km east of the origin', () => {
    const mesh = buildRoadRibbon(northRoute(100, 80000), 0, 500, options);
    expect(mesh.anchor.x).toBeCloseTo(80000, 6);
    expect(mesh.positions).toHaveLength(36);
    for (const value of mesh.positions) {
      expect(Number.isFinite(value)).toBe(true);
      expect(Math.abs(value)).toBeLessThanOrEqual(600);
    }
    expectNear(vertex(mesh, 0), [-3, 0, 0], 1e-6);
  });

  it.each([0, 100])('uses u=0/1 and v=(dist-from)/6 with from=%s', (from) => {
    const mesh = buildRoadRibbon(northRoute(), from, from + 500, options);
    expect(mesh.uvs).toHaveLength(24);
    for (let pair = 0; pair < 6; pair += 1) {
      expect(valueAt(mesh.uvs, pair * 4)).toBe(0);
      expect(valueAt(mesh.uvs, pair * 4 + 2)).toBe(1);
      for (const offset of [1, 3]) {
        expect(valueAt(mesh.uvs, pair * 4 + offset)).toBeCloseTo((pair * 100) / 6, 5);
      }
    }
    expect(valueAt(mesh.uvs, 3 * 4 + 1)).toBe(50);
  });

  it.each([
    { from: 500, to: 500 },
    { from: 600, to: 500 },
    { from: -1, to: 500 },
    { from: 0, to: 1000.000002 },
  ])('rejects invalid interval [$from,$to]', ({ from, to }) => {
    expect(() => buildRoadRibbon(northRoute(), from, to, options)).toThrow(RangeError);
  });

  it.each([0, -3])('rejects halfWidthM=%s', (halfWidthM) => {
    expect(() => buildRoadRibbon(northRoute(), 0, 500, { ...options, halfWidthM })).toThrow(
      RangeError,
    );
  });

  it.each([0, 1])('rejects a route with %s points', (count) => {
    expect(() => buildRoadRibbon(northRoute().slice(0, count), 0, 500, options)).toThrow(
      RangeError,
    );
  });
});
