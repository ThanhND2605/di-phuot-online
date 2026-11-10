import { describe, expect, it } from 'vitest';

import { buildRoadRibbon } from './road-ribbon.ts';
import type { MeshData } from './road-ribbon.ts';
import type { RoutePointLike } from './route-sampling.ts';

// Production: apps/web/src/world/terrain-config.ts and streamers.ts.
const options = { halfWidthM: 3.5, liftM: 0.15 };
type Vertex = readonly [number, number, number];
type Edge = readonly [Vertex, Vertex];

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

function fullRibbon(points: readonly RoutePointLike[]): MeshData {
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) throw new Error('Missing route');
  return buildRoadRibbon(points, first.distM, last.distM, options);
}

function expectUpward(mesh: MeshData): void {
  expect(mesh.indices.length).toBeGreaterThan(0);
  expect(mesh.indices.length % 3).toBe(0);
  const crossYs: number[] = [];
  for (let offset = 0; offset < mesh.indices.length; offset += 3) {
    const a = vertex(mesh, component(mesh.indices, offset));
    const b = vertex(mesh, component(mesh.indices, offset + 1));
    const c = vertex(mesh, component(mesh.indices, offset + 2));
    crossYs.push((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]));
  }
  const measured = {
    flipped: crossYs.filter((crossY) => crossY < 0).length,
    degenerate: crossYs.filter((crossY) => crossY === 0).length,
    crossYs,
  };
  expect(Math.min(...crossYs), JSON.stringify(measured)).toBeGreaterThan(0);
}

// Independent closed-segment intersection in XZ, including endpoint contact and
// collinear overlap. Only consecutive edges may share a point.
function orientation(a: Vertex, b: Vertex, c: Vertex): number {
  return (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
}

function onSegment(a: Vertex, b: Vertex, p: Vertex): boolean {
  return (
    Math.abs(orientation(a, b, p)) <= 1e-8 &&
    p[0] >= Math.min(a[0], b[0]) - 1e-8 &&
    p[0] <= Math.max(a[0], b[0]) + 1e-8 &&
    p[2] >= Math.min(a[2], b[2]) - 1e-8 &&
    p[2] <= Math.max(a[2], b[2]) + 1e-8
  );
}

function intersects([a, b]: Edge, [c, d]: Edge): boolean {
  const abc = orientation(a, b, c);
  const abd = orientation(a, b, d);
  const cda = orientation(c, d, a);
  const cdb = orientation(c, d, b);
  return (
    (abc * abd < 0 && cda * cdb < 0) ||
    onSegment(a, b, c) ||
    onSegment(a, b, d) ||
    onSegment(c, d, a) ||
    onSegment(c, d, b)
  );
}

function edgeIntersections(mesh: MeshData, side: 0 | 1) {
  // Ribbon API stores each longitudinal station as [left, right]. Checking the
  // actual edge coordinates prevents a winding-only repair hiding overlap.
  expect(mesh.positions.length % 6).toBe(0);
  const edges: Edge[] = [];
  for (let pair = 0; pair < mesh.positions.length / 6 - 1; pair++) {
    edges.push([vertex(mesh, pair * 2 + side), vertex(mesh, (pair + 1) * 2 + side)]);
  }
  const crossings: { first: number; second: number }[] = [];
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 2; j < edges.length; j++) {
      const a = edges[i];
      const b = edges[j];
      if (a === undefined || b === undefined) throw new Error('Missing boundary edge');
      if (intersects(a, b)) crossings.push({ first: i, second: j });
    }
  }
  return crossings;
}

const reproducer: RoutePointLike[] = [
  { x: 0, y: 0, elevM: 100, distM: 0 },
  { x: 0, y: 100, elevM: 100, distM: 100 },
  { x: 4, y: 100, elevM: 100, distM: 104 },
  { x: 4, y: 0, elevM: 100, distM: 204 },
];

function threeTurns(connectorM: number): RoutePointLike[] {
  // Three consecutive right-angle turns; both interior connectors have this
  // length. 2 and 5 m are < 2*halfWidth; the requested 7 m is exactly equal.
  return [
    { x: 0, y: 0, elevM: 100, distM: 0 },
    { x: 0, y: 100, elevM: 100, distM: 100 },
    { x: connectorM, y: 100, elevM: 100, distM: 100 + connectorM },
    { x: connectorM, y: 100 - connectorM, elevM: 100, distM: 100 + 2 * connectorM },
    { x: 100 + connectorM, y: 100 - connectorM, elevM: 100, distM: 200 + 2 * connectorM },
  ];
}

const fixtures = [
  { name: 'exact 4 m adversarial reproducer', points: reproducer },
  ...[2, 5, 7].map((length) => ({
    name: `three turns with ${length} m connectors`,
    points: threeTurns(length),
  })),
];

describe('overlapping ribbon miters', () => {
  it('(a) keeps every triangle upward in the exact 4 m reproducer', () => {
    expectUpward(fullRibbon(reproducer));
  });

  it.each([2, 5, 7])('(b) keeps three sharp turns upward with %s m connectors', (length) => {
    expectUpward(fullRibbon(threeTurns(length)));
  });

  describe.each(fixtures)('$name', ({ points }) => {
    it.each([0, 1] as const)(
      '(c) has no nonadjacent intersections on boundary side %s (0=left, 1=right)',
      (side) => {
        const crossings = edgeIntersections(fullRibbon(points), side);
        expect(crossings, JSON.stringify({ side, crossings })).toEqual([]);
      },
    );
  });

  it.each([2, 5, 7])(
    '(d) matches adjacent chunk edges between sharp turns with %s m connectors',
    (length) => {
      const points = threeTurns(length);
      const end = 200 + 2 * length;
      // Exercise each exact corner plus midpoint seams between the sharp turns.
      const seams = [100, 100 + length / 2, 100 + length, 100 + 1.5 * length, 100 + 2 * length];
      let maximumSeamErrorM = 0;
      for (const seam of seams) {
        const before = buildRoadRibbon(points, 0, seam, options);
        const after = buildRoadRibbon(points, seam, end, options);
        for (const side of [0, 1]) {
          const a = vertex(before, before.positions.length / 3 - 2 + side);
          const b = vertex(after, side);
          maximumSeamErrorM = Math.max(
            maximumSeamErrorM,
            Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
          );
        }
      }
      expect(maximumSeamErrorM, JSON.stringify({ length, maximumSeamErrorM })).toBeLessThanOrEqual(
        1e-3,
      );
    },
  );
});
