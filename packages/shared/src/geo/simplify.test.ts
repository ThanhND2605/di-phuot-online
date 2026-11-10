import { describe, expect, it } from 'vitest';

import { simplifyDouglasPeucker } from './simplify.ts';

describe('simplifyDouglasPeucker', () => {
  it('reduces a straight line to its endpoints', () => {
    const points = Array.from({ length: 20 }, (_, x) => ({ x, y: 0 }));
    expect(simplifyDouglasPeucker(points, 0.1)).toEqual([points[0], points[19]]);
  });

  it('keeps the corner of an L shape', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 5, y: 5 },
    ];
    expect(simplifyDouglasPeucker(points, 1)).toEqual(points);
  });

  it('keeps all non-collinear points at zero tolerance', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 0 },
      { x: 3, y: 1 },
    ];
    expect(simplifyDouglasPeucker(points, 0)).toEqual(points);
  });

  it('preserves original object references and copies short arrays', () => {
    const points = [
      { x: 0, y: 0, lat: 23, lon: 105 },
      { x: 1, y: 0, lat: 23, lon: 105.01 },
      { x: 2, y: 0, lat: 23, lon: 105.02 },
    ];
    const simplified = simplifyDouglasPeucker(points, 0);
    expect(simplified[0]).toBe(points[0]);
    expect(simplified[1]).toBe(points[2]);
    const short = simplifyDouglasPeucker(points.slice(0, 2), 1);
    expect(short).not.toBe(points);
    expect(short[0]).toBe(points[0]);
  });

  it('handles 50,000 slightly zigzagging points without recursion', () => {
    const points = Array.from({ length: 50_000 }, (_, x) => ({ x, y: x % 2 === 0 ? 0 : 0.01 }));
    const simplified = simplifyDouglasPeucker(points, 0.02);
    expect(simplified).toHaveLength(2);
    expect(simplified[0]).toBe(points[0]);
    expect(simplified[1]).toBe(points[49_999]);
  });

  it('rejects negative and NaN tolerances', () => {
    expect(() => simplifyDouglasPeucker([], -1)).toThrow(RangeError);
    expect(() => simplifyDouglasPeucker([], NaN)).toThrow(RangeError);
  });
});
