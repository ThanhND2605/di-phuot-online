import { describe, expect, it } from 'vitest';

import {
  ROUTE_CHUNK_LENGTH_M,
  chunkCount,
  chunkRange,
  chunksInRange,
  sampleRouteAt,
} from './route-sampling.ts';
import type { RoutePointLike } from './route-sampling.ts';

const route: readonly RoutePointLike[] = [
  { x: 0, y: 0, elevM: 100, distM: 0 },
  { x: 0, y: 1000, elevM: 200, distM: 1000 },
  { x: 1000, y: 1000, elevM: 200, distM: 2000 },
];

describe('sampleRouteAt', () => {
  it.each([
    [500, 0, 500, 150, 0],
    [1500, 500, 1000, 200, Math.PI / 2],
    [-5, 0, 0, 100, 0],
    [99999, 1000, 1000, 200, Math.PI / 2],
  ])('samples/clamps d=%s to (%s, %s), elevation %s and heading %s', (d, x, y, elev, heading) => {
    const sample = sampleRouteAt(route, d);
    expect(sample.x).toBe(x);
    expect(sample.y).toBe(y);
    expect(sample.elevM).toBe(elev);
    expect(sample.distM).toBe(Math.max(0, Math.min(2000, d)));
    expect(Math.abs(sample.headingRad - heading)).toBeLessThanOrEqual(1e-9);
  });

  it('returns the exact corner without requiring either adjacent segment heading', () => {
    expect(sampleRouteAt(route, 1000)).toMatchObject({
      x: 0,
      y: 1000,
      elevM: 200,
      distM: 1000,
    });
  });

  it.each([0, 500, 1000, 1500, 2000])(
    'handles consecutive equal distances at the start, corner and end at d=%s',
    (d) => {
      const repeated: RoutePointLike[] = route.flatMap((point) => [point, { ...point }]);
      const sample = sampleRouteAt(repeated, d);
      for (const value of Object.values(sample)) expect(Number.isFinite(value)).toBe(true);
      expect(sample).toMatchObject({
        x: Math.max(0, d - 1000),
        y: Math.min(d, 1000),
        elevM: 100 + Math.min(d, 1000) / 10,
        distM: d,
      });
    },
  );
});

describe('route chunks', () => {
  it('defines 500 metre chunks', () => {
    expect(ROUTE_CHUNK_LENGTH_M).toBe(500);
  });

  it.each([
    [2000, 4],
    [2001, 5],
    [0.5, 1],
    [0, 1],
  ])('counts length %s as %s chunks, with a minimum of one', (length, count) => {
    expect(chunkCount(length)).toBe(count);
  });

  it.each([
    [0, 2001, 0, 500],
    [3, 2000, 1500, 2000],
    [4, 2001, 2000, 2001],
  ])('ranges chunk %s of length %s from %s to %s', (index, length, fromDistM, toDistM) => {
    expect(chunkRange(index, length)).toEqual({ fromDistM, toDistM });
  });

  it.each([-1, 5])('rejects out-of-range chunk index %s', (index) => {
    expect(() => chunkRange(index, 2001)).toThrow(RangeError);
  });

  it.each([
    { distM: 1600, rangeM: 1500, expected: [0, 1, 2, 3, 4, 5, 6] },
    { distM: 0, rangeM: 1500, expected: [0, 1, 2, 3] },
    // ceil(166600 / 500) = 334; [165100,168100] intersects indices 330..333 (four).
    { distM: 166600, rangeM: 1500, expected: [330, 331, 332, 333] },
    // Closed chunk intervals both intersect the exact shared boundary.
    { distM: 500, rangeM: 0, expected: [0, 1] },
  ])(
    'returns sorted unique intersecting chunks around $distM ± $rangeM',
    ({ distM, rangeM, expected }) => {
      const chunks = chunksInRange(distM, rangeM, 166600);
      expect(chunks).toEqual(expected);
      expect(new Set(chunks).size).toBe(chunks.length);
      expect(chunks).toEqual([...chunks].sort((a, b) => a - b));
    },
  );
});
