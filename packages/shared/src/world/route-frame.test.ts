import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import { ROUTE_FRAME_WINDOW_M, routeFrameAt } from '../index.ts';
import type { RouteFrame, RoutePointLike } from '../index.ts';

function straight(grade = 0): RoutePointLike[] {
  return Array.from({ length: 51 }, (_, i) => ({
    x: 0,
    y: i * 2,
    elevM: 100 + grade * i * 2,
    distM: i * 2,
  }));
}

function arc(direction: number, initialHeading = 0): RoutePointLike[] {
  const radiusM = 50;
  return Array.from({ length: 101 }, (_, distM) => {
    const angle = initialHeading + (direction * distM) / radiusM;
    return {
      x: direction * radiusM * (Math.cos(initialHeading) - Math.cos(angle)),
      y: direction * radiusM * (Math.sin(angle) - Math.sin(initialHeading)),
      elevM: 100,
      distM,
    };
  });
}

describe('routeFrameAt', () => {
  it('uses a 30 metre default window on a flat straight route', () => {
    expect(ROUTE_FRAME_WINDOW_M).toBe(30);
    expect(routeFrameAt(straight(), 50)).toEqual({ grade: 0, curvaturePerM: 0 });
  });

  it.each([0.1, -0.1])('measures a uniform grade of %s', (grade) => {
    expect(routeFrameAt(straight(grade), 50).grade).toBeCloseTo(grade, 12);
  });

  it.each([1, -1])('measures signed curvature on a 50 metre radius arc (%s)', (direction) => {
    const frame = routeFrameAt(arc(direction), 50);
    expect(Math.abs(frame.curvaturePerM - direction / 50)).toBeLessThanOrEqual(0.02 * 0.05);
    expect(frame.grade).toBe(0);
  });

  it.each([1, -1])('wraps a southward heading crossing with turn sign %s', (direction) => {
    const frame = routeFrameAt(arc(direction, Math.PI - direction), 50);
    expect(frame.curvaturePerM * direction).toBeGreaterThan(0);
    expect(Math.abs(frame.curvaturePerM - direction / 50)).toBeLessThanOrEqual(0.001);
  });

  it.each([
    [0, 15, 0.1],
    [5, 20, 0.15],
    [95, 20, 0.3],
    [100, 15, 0.3],
  ])('uses the clipped span at d=%s (span %s)', (distM, spanM, expectedGrade) => {
    const points: RoutePointLike[] = [
      { x: 0, y: 0, elevM: 0, distM: 0 },
      { x: 0, y: 10, elevM: 0, distM: 10 },
      { x: 90, y: 10, elevM: 27, distM: 100 },
    ];
    const frame = routeFrameAt(points, distM);
    expect(frame.grade).toBeCloseTo(expectedGrade, 12);
    expect(frame.curvaturePerM).toBeCloseTo(distM >= 95 ? 0 : Math.PI / 2 / spanM, 12);
    for (const value of Object.values(frame)) expect(Number.isFinite(value)).toBe(true);
  });

  it.each([-100, 200, -Number.MAX_VALUE, Number.MAX_VALUE])(
    'returns zero when the entire window clamps to one endpoint at %s',
    (distM) => {
      expect(routeFrameAt(straight(0.1), distM)).toEqual({ grade: 0, curvaturePerM: 0 });
    },
  );

  it('clamps a window wider than the route, including finite arithmetic overflow', () => {
    expect(routeFrameAt(straight(0.1), 50, 1000).grade).toBeCloseTo(0.1, 12);
    expect(routeFrameAt(straight(), Number.MAX_VALUE, Number.MAX_VALUE)).toEqual({
      grade: 0,
      curvaturePerM: 0,
    });
  });

  it('returns zero for a single point and for a zero distance route', () => {
    const point = { x: 0, y: 0, elevM: 100, distM: 10 };
    expect(routeFrameAt([point], 10)).toEqual({ grade: 0, curvaturePerM: 0 });
    expect(routeFrameAt([point, { ...point }], 10)).toEqual({ grade: 0, curvaturePerM: 0 });
  });

  it.each([NaN, Infinity, -Infinity])('rejects non-finite distance %s', (distM) => {
    expect(() => routeFrameAt(straight(), distM)).toThrow(RangeError);
  });

  it.each([0, -1, NaN, Infinity, -Infinity])('rejects invalid window %s', (windowM) => {
    expect(() => routeFrameAt(straight(), 50, windowM)).toThrow(RangeError);
  });

  it('rejects an empty route', () => {
    expect(() => routeFrameAt([], 0)).toThrow(RangeError);
  });

  it('maps an exact negative half-turn to positive pi', () => {
    const points: RoutePointLike[] = [
      { x: 0, y: 0, elevM: 0, distM: 0 },
      { x: 0, y: -10, elevM: 0, distM: 10 },
      { x: 0, y: 0, elevM: 0, distM: 20 },
    ];
    expect(routeFrameAt(points, 10, 20).curvaturePerM).toBeCloseTo(Math.PI / 20, 12);
  });

  it('rejects arithmetic overflow instead of returning a non-finite frame', () => {
    const points: RoutePointLike[] = [
      { x: 0, y: 0, elevM: -Number.MAX_VALUE, distM: 0 },
      { x: 0, y: 1, elevM: Number.MAX_VALUE, distM: 1 },
    ];
    expect(() => routeFrameAt(points, 0.5)).toThrow(RangeError);
  });

  it('smooths deterministic alternating elevation noise at two metre spacing', () => {
    const points = straight(0.1).map((point, i) => ({
      ...point,
      elevM: point.elevM + (i % 2 === 0 ? 1 : -1),
    }));
    for (let distM = 15; distM <= 85; distM += 0.5) {
      const frame = routeFrameAt(points, distM);
      expect(frame.grade).toBeGreaterThanOrEqual(0.03);
      expect(frame.grade).toBeLessThanOrEqual(0.17);
    }
  });

  it('preserves a uniform grade across arbitrary clipped windows without mutating points', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 100, noNaN: true }),
        fc.double({ min: 1, max: 200, noNaN: true }),
        (grade, distM, windowM) => {
          const points = straight(grade);
          const before = points.map((point) => ({ ...point }));
          const frame: RouteFrame = routeFrameAt(points, distM, windowM);
          expect(frame.grade).toBeCloseTo(grade, 10);
          expect(frame.curvaturePerM).toBe(0);
          expect(points).toEqual(before);
        },
      ),
    );
  });
});
