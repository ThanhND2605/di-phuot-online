import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { RoutePoint } from './schema.ts';
import {
  ROUTE_SMOOTH_MAX_SEGMENT_M,
  ROUTE_SMOOTH_MAX_TURN_DEG,
  smoothRoutePoints,
} from './smooth.ts';

type Position = readonly [x: number, y: number, elevM?: number];

function makePoints(positions: readonly Position[]): RoutePoint[] {
  let distM = 0;
  return positions.map(([x, y, elevM = 100], index) => {
    const previous = positions[index - 1];
    if (previous) distM += Math.hypot(x - previous[0], y - previous[1]);
    return { x, y, elevM, distM, lat: 23 + index / 10000, lon: 105 + index / 10000 };
  });
}

function pointAt(points: readonly RoutePoint[], index: number): RoutePoint {
  const point = points[index];
  if (!point) throw new Error(`Missing test point ${index}`);
  return point;
}

function expectOriginals(points: readonly RoutePoint[], result: readonly RoutePoint[]): void {
  expect(result.length).toBeGreaterThanOrEqual(points.length);
  expect(result[0]).toEqual(points[0]);
  expect(result.at(-1)).toEqual(points.at(-1));
  let cursor = 0;
  for (const original of points) {
    while (cursor < result.length && pointAt(result, cursor).distM < original.distM) cursor += 1;
    // Deep equality checks all six fields exactly, without requiring object identity.
    expect(result[cursor]).toEqual(original);
    cursor += 1;
  }
  for (let i = 1; i < result.length; i += 1) {
    expect(pointAt(result, i).distM).toBeGreaterThan(pointAt(result, i - 1).distM);
  }
}

function expectGeometry(points: readonly RoutePoint[], maxTurnDeg = 2, maxSegmentM = 10): void {
  expect(points.length).toBeGreaterThanOrEqual(2);
  for (let i = 1; i < points.length; i += 1) {
    const a = pointAt(points, i - 1);
    const b = pointAt(points, i);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthM = Math.hypot(dx, dy);
    expect(lengthM).toBeGreaterThan(0);
    expect(lengthM).toBeLessThanOrEqual(maxSegmentM + 1e-6);
    if (i < 2) continue;
    const previous = pointAt(points, i - 2);
    const ux = a.x - previous.x;
    const uy = a.y - previous.y;
    const turnDeg = (Math.abs(Math.atan2(ux * dy - uy * dx, ux * dx + uy * dy)) * 180) / Math.PI;
    expect(turnDeg, `turn at output point ${i - 1}`).toBeLessThanOrEqual(maxTurnDeg + 1e-6);
  }
}

function cross(a: RoutePoint, b: RoutePoint, c: RoutePoint): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a: RoutePoint, b: RoutePoint, p: RoutePoint): boolean {
  return (
    Math.abs(cross(a, b, p)) <= 1e-9 &&
    p.x >= Math.min(a.x, b.x) - 1e-9 &&
    p.x <= Math.max(a.x, b.x) + 1e-9 &&
    p.y >= Math.min(a.y, b.y) - 1e-9 &&
    p.y <= Math.max(a.y, b.y) + 1e-9
  );
}

function intersects(a: RoutePoint, b: RoutePoint, c: RoutePoint, d: RoutePoint): boolean {
  const abC = cross(a, b, c);
  const abD = cross(a, b, d);
  const cdA = cross(c, d, a);
  const cdB = cross(c, d, b);
  return (
    (abC * abD < 0 && cdA * cdB < 0) ||
    onSegment(a, b, c) ||
    onSegment(a, b, d) ||
    onSegment(c, d, a) ||
    onSegment(c, d, b)
  );
}

const corner = makePoints([
  [0, 0],
  [0, 25],
  [0, 50],
  [25, 50],
  [50, 50],
]);

describe('smoothRoutePoints acceptance', () => {
  it('exports the default limits of 2 degrees and 10 metres', () => {
    expect(ROUTE_SMOOTH_MAX_TURN_DEG).toBe(2);
    expect(ROUTE_SMOOTH_MAX_SEGMENT_M).toBe(10);
  });

  it('rejects fewer than two points with RangeError', () => {
    expect(() => smoothRoutePoints([])).toThrow(RangeError);
    expect(() => smoothRoutePoints(makePoints([[0, 0]]))).toThrow(RangeError);
  });

  it('rejects non-finite x, y, elevM and distM at every input position', () => {
    const fields = ['x', 'y', 'elevM', 'distM'] as const;
    for (const field of fields) {
      for (const value of [NaN, Infinity, -Infinity]) {
        for (let index = 0; index < corner.length; index += 1) {
          const invalid = corner.map((point, i) =>
            i === index ? { ...point, [field]: value } : point,
          );
          expect(() => smoothRoutePoints(invalid)).toThrow(RangeError);
        }
      }
    }
  });

  it('rejects equal or decreasing distances with RangeError', () => {
    for (const distM of [0, -1]) {
      const invalid = makePoints([
        [0, 0],
        [0, 20],
        [20, 20],
      ]);
      invalid[1] = { ...pointAt(invalid, 1), distM };
      expect(() => smoothRoutePoints(invalid)).toThrow(RangeError);
    }
  });

  it('rejects non-positive or non-finite smoothing options with RangeError', () => {
    for (const value of [0, -1, NaN, Infinity, -Infinity]) {
      expect(() => smoothRoutePoints(corner, { maxTurnDeg: value })).toThrow(RangeError);
      expect(() => smoothRoutePoints(corner, { maxSegmentM: value })).toThrow(RangeError);
    }
  });

  it('subdivides two points into collinear segments of at most 10 metres and preserves endpoints', () => {
    const points = makePoints([
      [10, 20],
      [70, 100],
    ]);
    const result: RoutePoint[] = smoothRoutePoints(points);
    expectOriginals(points, result);
    expectGeometry(result);
    const a = pointAt(points, 0);
    const b = pointAt(points, 1);
    for (const point of result) expect(Math.abs(cross(a, b, point))).toBeLessThanOrEqual(1e-6);
  });

  it('keeps a straight line with unequal 5, 33, 12 and 48 metre spacings and identical headings', () => {
    // A non-axis-aligned line also checks the atan2(dx, dy) convention.
    const points = makePoints([0, 5, 38, 50, 98].map((d) => [0.6 * d, 0.8 * d] as const));
    const result: RoutePoint[] = smoothRoutePoints(points);
    expectOriginals(points, result);
    expectGeometry(result);
    for (const point of result) {
      expect(Math.abs(0.8 * point.x - 0.6 * point.y)).toBeLessThanOrEqual(1e-6);
    }
    for (let i = 1; i < result.length; i += 1) {
      const a = pointAt(result, i - 1);
      const b = pointAt(result, i);
      expect(Math.abs(Math.atan2(b.x - a.x, b.y - a.y) - Math.atan2(0.6, 0.8))).toBeLessThanOrEqual(
        1e-9,
      );
    }
  });

  it('preserves every original point exactly in order with strictly increasing original kilometre markers', () => {
    const points = makePoints([
      [0, 0, 120],
      [4, 17, 135],
      [22, 29, 90],
      [55, 26, 160],
    ]);
    const result: RoutePoint[] = smoothRoutePoints(points);
    expectOriginals(points, result);
  });

  it('smooths every L corner to at most 2 degrees with segments at most 10 metres', () => {
    const result: RoutePoint[] = smoothRoutePoints(corner);
    expectOriginals(corner, result);
    expectGeometry(result, 2, 10);
  });

  it('honours L corner options of 1 degree and 4 metre segments', () => {
    const result: RoutePoint[] = smoothRoutePoints(corner, { maxTurnDeg: 1, maxSegmentM: 4 });
    expectOriginals(corner, result);
    expectGeometry(result, 1, 4);
  });

  it('stays within 0.5 metres of a radius-60 semicircle sampled every 30 degrees', () => {
    const points = makePoints(
      Array.from({ length: 7 }, (_, i) => {
        const angle = (i * Math.PI) / 6;
        return [60 * Math.cos(angle), 60 * Math.sin(angle)] as const;
      }),
    );
    const result: RoutePoint[] = smoothRoutePoints(points);
    expectOriginals(points, result);
    expectGeometry(result);
    for (const point of result) {
      expect(Math.abs(Math.hypot(point.x, point.y) - 60)).toBeLessThanOrEqual(0.5);
    }
  });

  it('smooths a U hairpin without non-adjacent intersections or leaving the input box expanded by 3 metres', () => {
    const points = makePoints([
      [0, 0],
      [0, 20],
      [0, 40],
      [12, 40],
      [12, 20],
      [12, 0],
    ]);
    const result: RoutePoint[] = smoothRoutePoints(points);
    expectOriginals(points, result);
    expectGeometry(result);
    for (const point of result) {
      expect(point.x).toBeGreaterThanOrEqual(-3);
      expect(point.x).toBeLessThanOrEqual(15);
      expect(point.y).toBeGreaterThanOrEqual(-3);
      expect(point.y).toBeLessThanOrEqual(43);
    }
    for (let i = 1; i < result.length; i += 1) {
      for (let j = i + 2; j < result.length; j += 1) {
        expect(
          intersects(
            pointAt(result, i - 1),
            pointAt(result, i),
            pointAt(result, j - 1),
            pointAt(result, j),
          ),
          `segments ${i - 1} and ${j - 1}`,
        ).toBe(false);
      }
    }
  });

  it('never decreases elevation for increasing input elevations', () => {
    const points = corner.map((point, index) => ({
      ...point,
      elevM: [0, 1, 2, 500, 501][index] ?? 0,
    }));
    const result: RoutePoint[] = smoothRoutePoints(points);
    expectOriginals(points, result);
    for (let i = 1; i < result.length; i += 1) {
      expect(pointAt(result, i).elevM).toBeGreaterThanOrEqual(pointAt(result, i - 1).elevM);
    }
  });

  it('keeps constant input elevation exactly constant', () => {
    const result: RoutePoint[] = smoothRoutePoints(corner);
    expectOriginals(corner, result);
    for (const point of result) expect(point.elevM).toBe(100);
  });

  it('bounds new elevation, distM, latitude and longitude by the enclosing original pair', () => {
    const points = corner.map((point, index) => ({ ...point, elevM: index % 2 === 0 ? 50 : 1500 }));
    const result: RoutePoint[] = smoothRoutePoints(points);
    expectOriginals(points, result);
    let inserted = 0;
    let interval = 0;
    for (const point of result) {
      while (interval < points.length - 2 && point.distM > pointAt(points, interval + 1).distM)
        interval += 1;
      const a = pointAt(points, interval);
      const b = pointAt(points, interval + 1);
      if (point.distM === a.distM || point.distM === b.distM) continue;
      inserted += 1;
      expect(point.distM).toBeGreaterThan(a.distM);
      expect(point.distM).toBeLessThan(b.distM);
      for (const field of ['elevM', 'lat', 'lon'] as const) {
        expect(point[field]).toBeGreaterThanOrEqual(Math.min(a[field], b[field]));
        expect(point[field]).toBeLessThanOrEqual(Math.max(a[field], b[field]));
      }
    }
    expect(inserted).toBeGreaterThan(0);
  });

  it('preserves finite points, markers, endpoints and geometric limits for 100 random polylines', () => {
    const finiteElevation = fc.double({ min: 0, max: 2000, noNaN: true, noDefaultInfinity: true });
    const steps = fc.array(
      fc.record({
        lengthM: fc.double({ min: 5, max: 60, noNaN: true, noDefaultInfinity: true }),
        turnDeg: fc.double({ min: -120, max: 120, noNaN: true, noDefaultInfinity: true }),
        elevM: finiteElevation,
      }),
      { minLength: 2, maxLength: 29 },
    );
    fc.assert(
      fc.property(
        steps,
        finiteElevation,
        fc.integer({ min: -180, max: 180 }),
        (segments, elevM, initialDeg) => {
          const positions: Position[] = [[0, 0, elevM]];
          let x = 0;
          let y = 0;
          let heading = (initialDeg * Math.PI) / 180;
          for (const segment of segments) {
            heading += (segment.turnDeg * Math.PI) / 180;
            x += segment.lengthM * Math.sin(heading);
            y += segment.lengthM * Math.cos(heading);
            positions.push([x, y, segment.elevM]);
          }
          const points = makePoints(positions);
          const result: RoutePoint[] = smoothRoutePoints(points);
          expectOriginals(points, result);
          for (const point of result) {
            for (const field of ['x', 'y', 'elevM', 'distM', 'lat', 'lon'] as const) {
              expect(Number.isFinite(point[field]), field).toBe(true);
            }
          }
          expectGeometry(result);
        },
      ),
      { numRuns: 100, seed: 20261113 },
    );
  });
});
