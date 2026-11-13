import { describe, expect, it } from 'vitest';

import { routeHeadingAt } from './route-heading.ts';
import type { RoutePointLike } from './route-sampling.ts';

type Position = readonly [x: number, y: number];

function makePoints(positions: readonly Position[]): RoutePointLike[] {
  let distM = 0;
  return positions.map(([x, y], index) => {
    const previous = positions[index - 1];
    if (previous) distM += Math.hypot(x - previous[0], y - previous[1]);
    return { x, y, elevM: 100, distM, lat: 23 + index / 10000, lon: 105 + index / 10000 };
  });
}

function angleDifference(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

function expectHeading(actual: number, expected: number): void {
  expect(Number.isFinite(actual)).toBe(true);
  expect(actual).toBeGreaterThan(-Math.PI);
  expect(actual).toBeLessThanOrEqual(Math.PI);
  expect(Math.abs(angleDifference(actual, expected))).toBeLessThanOrEqual(1e-9);
}

function expectContinuous(points: readonly RoutePointLike[], lengthM: number): void {
  let previous: number = routeHeadingAt(points, 0);
  expect(Number.isFinite(previous)).toBe(true);
  for (let step = 1; step <= Math.ceil(lengthM / 0.05); step += 1) {
    const distM = Math.min(step * 0.05, lengthM);
    const heading: number = routeHeadingAt(points, distM);
    expect(Number.isFinite(heading)).toBe(true);
    expect(heading).toBeGreaterThan(-Math.PI);
    expect(heading).toBeLessThanOrEqual(Math.PI);
    expect((Math.abs(angleDifference(heading, previous)) * 180) / Math.PI).toBeLessThanOrEqual(0.5);
    previous = heading;
  }
}

const corner = makePoints([
  [0, 0],
  [0, 40],
  [40, 40],
]);

describe('routeHeadingAt acceptance', () => {
  it('rejects non-finite query distances with RangeError', () => {
    for (const distM of [NaN, Infinity, -Infinity]) {
      expect(() => routeHeadingAt(corner, distM)).toThrow(RangeError);
    }
  });

  it('rejects fewer than two points with RangeError', () => {
    expect(() => routeHeadingAt([], 0)).toThrow(RangeError);
    expect(() => routeHeadingAt(makePoints([[0, 0]]), 0)).toThrow(RangeError);
  });

  it('returns the line heading throughout straight routes in every compass quadrant', () => {
    for (const heading of [
      0,
      Math.PI / 4,
      Math.PI / 2,
      (3 * Math.PI) / 4,
      Math.PI,
      -Math.PI / 2,
      -Math.PI / 4,
    ]) {
      const points = makePoints(
        [0, 20, 60, 100].map(
          (distM) => [distM * Math.sin(heading), distM * Math.cos(heading)] as const,
        ),
      );
      for (let step = 0; step <= 2000; step += 1) {
        expectHeading(routeHeadingAt(points, step * 0.05), heading);
      }
    }
  });

  it('clamps before the start to the first segment and after the end to the last segment', () => {
    for (const distM of [-1e6, -1, 0]) expectHeading(routeHeadingAt(corner, distM), 0);
    for (const distM of [80, 81, 1e6]) expectHeading(routeHeadingAt(corner, distM), Math.PI / 2);
  });

  it('uses the 45 degree bisector at an L vertex and interpolates headings inside each segment', () => {
    expectHeading(routeHeadingAt(corner, 40), Math.PI / 4);
    const firstMidpoint: number = routeHeadingAt(corner, 20);
    expect(firstMidpoint).toBeGreaterThan(0);
    expect(firstMidpoint).toBeLessThan(Math.PI / 4);
    expectHeading(firstMidpoint, Math.PI / 8);
    expectHeading(routeHeadingAt(corner, 60), (3 * Math.PI) / 8);
  });

  it('changes by at most 0.5 degrees per 0.05 metre throughout an L including its vertex', () => {
    expectContinuous(corner, 80);
  });

  it('takes the short arc from 175 to -175 degrees through south with normalized continuous headings', () => {
    const headingA = (175 * Math.PI) / 180;
    const headingB = (-175 * Math.PI) / 180;
    const x = 40 * Math.sin(headingA);
    const y = 40 * Math.cos(headingA);
    const points = makePoints([
      [0, 0],
      [x, y],
      [x + 40 * Math.sin(headingB), y + 40 * Math.cos(headingB)],
    ]);
    expectHeading(routeHeadingAt(points, 0), headingA);
    expectHeading(routeHeadingAt(points, 20), (177.5 * Math.PI) / 180);
    // The normalization interval includes +pi and excludes -pi.
    const south: number = routeHeadingAt(points, 40);
    expect(Math.abs(south - Math.PI)).toBeLessThanOrEqual(1e-9);
    expectHeading(routeHeadingAt(points, 60), (-177.5 * Math.PI) / 180);
    expectHeading(routeHeadingAt(points, 80), headingB);
    expectContinuous(points, 80);
  });

  it('handles consecutive duplicate distances at the start, corner and end without NaN', () => {
    // RoutePointLike permits equal distM; mirror the existing route-sampling regression fixture.
    const repeated = corner.flatMap((point) => [point, { ...point }]);
    for (const distM of [-1, 0, 0.05, 20, 39.95, 40, 40.05, 60, 79.95, 80, 81]) {
      const heading: number = routeHeadingAt(repeated, distM);
      expectHeading(heading, routeHeadingAt(corner, distM));
    }
  });
});
