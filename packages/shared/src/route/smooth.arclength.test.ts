import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { RoutePoint } from './schema.ts';
import { smoothRoutePoints } from './smooth.ts';

type Position = readonly [x: number, y: number];

function makePoints(positions: readonly Position[]): RoutePoint[] {
  let distM = 0;
  return positions.map(([x, y], index) => {
    const previous = positions[index - 1];
    if (previous) distM += Math.hypot(x - previous[0], y - previous[1]);
    return { x, y, distM, elevM: 100, lat: 23 + index / 10000, lon: 105 + index / 10000 };
  });
}

function pointAt(points: readonly RoutePoint[], index: number): RoutePoint {
  const point = points[index];
  if (!point) throw new Error(`Missing test point ${index}`);
  return point;
}

function segment(a: RoutePoint, b: RoutePoint) {
  const lengthM = Math.hypot(b.x - a.x, b.y - a.y);
  const deltaDistM = b.distM - a.distM;
  expect(lengthM).toBeGreaterThan(0);
  expect(deltaDistM).toBeGreaterThan(0);
  return { lengthM, ratio: lengthM / deltaDistM };
}

function spans(originals: readonly RoutePoint[], result: readonly RoutePoint[]) {
  const intervals: { fromDistM: number; lengths: number[]; ratios: number[] }[] = [];
  expect(result[0]).toEqual(originals[0]);
  let cursor = 0;
  for (let i = 1; i < originals.length; i++) {
    const end = pointAt(originals, i);
    const interval = {
      fromDistM: pointAt(originals, i - 1).distM,
      lengths: [] as number[],
      ratios: [] as number[],
    };
    while (pointAt(result, cursor).distM < end.distM) {
      const a = pointAt(result, cursor);
      const b = pointAt(result, ++cursor);
      expect(b.distM).toBeLessThanOrEqual(end.distM);
      const measured = segment(a, b);
      interval.lengths.push(measured.lengthM);
      interval.ratios.push(measured.ratio);
    }
    // Span boundaries must be the original markers, including their exact distM.
    expect(pointAt(result, cursor)).toEqual(end);
    expect(interval.lengths.length).toBeGreaterThan(0);
    intervals.push(interval);
  }
  expect(cursor).toBe(result.length - 1);
  return intervals;
}

function expectUniformSpeed(originals: readonly RoutePoint[], result: readonly RoutePoint[]): void {
  for (const { fromDistM, ratios } of spans(originals, result)) {
    const min = Math.min(...ratios);
    const max = Math.max(...ratios);
    // Chord measurements may differ slightly from the equal spline arc lengths.
    expect((max - min) / min, `speed spread in span starting at ${fromDistM}`).toBeLessThanOrEqual(
      1e-3,
    );
  }
}

function expectBalancedSpacing(
  originals: readonly RoutePoint[],
  result: readonly RoutePoint[],
): void {
  spans(originals, result);
  // Adaptive steps may follow curvature, but a sliver next to a full step pinches the ribbon.
  for (let i = 2; i < result.length; i++) {
    const before = segment(pointAt(result, i - 2), pointAt(result, i - 1)).lengthM;
    const after = segment(pointAt(result, i - 1), pointAt(result, i)).lengthM;
    expect(
      Math.min(before, after) / Math.max(before, after),
      `neighbouring segments at output point ${i - 1}`,
    ).toBeGreaterThanOrEqual(0.25);
  }
}

const fixtures = [
  {
    name: 'L corner',
    points: makePoints([
      [0, 0],
      [0, 25],
      [0, 50],
      [25, 50],
      [50, 50],
    ]),
  },
  {
    name: 'radius-60 semicircle sampled every 30 degrees',
    points: makePoints(
      Array.from({ length: 7 }, (_, i) => {
        const angle = (i * Math.PI) / 6;
        return [60 * Math.cos(angle), 60 * Math.sin(angle)] as const;
      }),
    ),
  },
  {
    name: 'U hairpin',
    points: makePoints([
      [0, 0],
      [0, 20],
      [0, 40],
      [12, 40],
      [12, 20],
      [12, 0],
    ]),
  },
];

const polylines = fc
  .tuple(
    fc.array(
      fc.record({
        lengthM: fc.double({ min: 5, max: 60, noNaN: true, noDefaultInfinity: true }),
        turnDeg: fc.double({ min: -120, max: 120, noNaN: true, noDefaultInfinity: true }),
      }),
      { minLength: 2, maxLength: 29 },
    ),
    fc.integer({ min: -180, max: 180 }),
  )
  .map(([steps, initialDeg]) => {
    const positions: Position[] = [[0, 0]];
    let x = 0;
    let y = 0;
    let heading = (initialDeg * Math.PI) / 180;
    for (const step of steps) {
      heading += (step.turnDeg * Math.PI) / 180;
      x += step.lengthM * Math.sin(heading);
      y += step.lengthM * Math.cos(heading);
      positions.push([x, y]);
    }
    return makePoints(positions);
  });

const propertyOptions = { numRuns: 100, seed: 20261113 };

describe('smoothRoutePoints arc-length acceptance', () => {
  describe.each(fixtures)('$name', ({ points }) => {
    it('keeps chord length / delta distM uniform within 1e-3 relative error in every original span', () => {
      expectUniformSpeed(points, smoothRoutePoints(points));
    });

    it('keeps every pair of neighbouring segments within a factor of four', () => {
      expectBalancedSpacing(points, smoothRoutePoints(points));
    });
  });

  it('keeps speed uniform within each original span for 100 seeded random polylines', () => {
    fc.assert(
      fc.property(polylines, (points) => {
        expectUniformSpeed(points, smoothRoutePoints(points));
      }),
      propertyOptions,
    );
  });

  it('keeps neighbouring segments within a factor of four for 100 seeded random polylines', () => {
    fc.assert(
      fc.property(polylines, (points) => {
        expectBalancedSpacing(points, smoothRoutePoints(points));
      }),
      propertyOptions,
    );
  });

  it('keeps every chord length / delta distM in [0.99, 1.6] for 100 seeded random polylines', () => {
    fc.assert(
      fc.property(polylines, (points) => {
        const result = smoothRoutePoints(points);
        const ratios = spans(points, result).flatMap((span) => span.ratios);
        expect(Math.min(...ratios)).toBeGreaterThanOrEqual(0.99);
        expect(Math.max(...ratios)).toBeLessThanOrEqual(1.6);
      }),
      propertyOptions,
    );
  });

  it('retains turns at most 2 degrees and segments at most 10 metres for 100 seeded random polylines', () => {
    fc.assert(
      fc.property(polylines, (points) => {
        const result = smoothRoutePoints(points);
        let maxLengthM = 0;
        let maxTurnDeg = 0;
        for (let i = 1; i < result.length; i++) {
          const a = pointAt(result, i - 1);
          const b = pointAt(result, i);
          maxLengthM = Math.max(maxLengthM, segment(a, b).lengthM);
          if (i < 2) continue;
          const previous = pointAt(result, i - 2);
          const ux = a.x - previous.x;
          const uy = a.y - previous.y;
          const vx = b.x - a.x;
          const vy = b.y - a.y;
          maxTurnDeg = Math.max(
            maxTurnDeg,
            (Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) * 180) / Math.PI,
          );
        }
        expect(maxLengthM).toBeLessThanOrEqual(10 + 1e-6);
        expect(maxTurnDeg).toBeLessThanOrEqual(2 + 1e-6);
      }),
      propertyOptions,
    );
  });
});
