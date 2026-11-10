import { describe, expect, it } from 'vitest';

import {
  cumulativeDistances,
  polylineLength,
  projectOntoPolyline,
  smoothByDistance,
} from './polyline.ts';

describe('polyline distances', () => {
  it('handles empty and single-point polylines', () => {
    expect(cumulativeDistances([])).toEqual([]);
    expect(polylineLength([])).toBe(0);
    expect(cumulativeDistances([{ x: 4, y: 7 }])).toEqual([0]);
    expect(polylineLength([{ x: 4, y: 7 }])).toBe(0);
  });

  it('adds 3-4 right-angle segments', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 3, y: 4 },
    ];
    expect(cumulativeDistances(points)).toEqual([0, 3, 7]);
    expect(polylineLength(points)).toBe(7);
  });
});

describe('projectOntoPolyline', () => {
  const points = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
  ];

  it('projects to the middle of a segment with correct offset and distance', () => {
    expect(projectOntoPolyline(points, { x: 4, y: 3 })).toEqual({
      segmentIndex: 0,
      t: 0.4,
      point: { x: 4, y: 0 },
      distanceAlong: 4,
      offset: 3,
    });
  });

  it('clamps before the first and after the last point', () => {
    expect(projectOntoPolyline(points, { x: -2, y: 0 })).toMatchObject({
      segmentIndex: 0,
      t: 0,
      point: { x: 0, y: 0 },
      distanceAlong: 0,
      offset: 2,
    });
    expect(projectOntoPolyline(points, { x: 13, y: 0 })).toMatchObject({
      segmentIndex: 0,
      t: 1,
      point: { x: 10, y: 0 },
      distanceAlong: 10,
      offset: 3,
    });
  });

  it('skips zero-length segments without dividing by zero', () => {
    const repeated = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ];
    expect(projectOntoPolyline(repeated, { x: 5, y: 2 })).toMatchObject({
      segmentIndex: 1,
      t: 0.5,
      distanceAlong: 5,
      offset: 2,
    });
    expect(
      projectOntoPolyline(
        [
          { x: 0, y: 0 },
          { x: 0, y: 0 },
        ],
        { x: 3, y: 4 },
      ).offset,
    ).toBe(5);
  });

  it('rejects polylines with fewer than two points', () => {
    expect(() => projectOntoPolyline([], { x: 0, y: 0 })).toThrow(RangeError);
    expect(() => projectOntoPolyline([{ x: 0, y: 0 }], { x: 0, y: 0 })).toThrow(RangeError);
  });
});

describe('smoothByDistance', () => {
  it('preserves constant values and handles empty input', () => {
    expect(smoothByDistance([7, 7, 7], [0, 2, 10], 6)).toEqual([7, 7, 7]);
    expect(smoothByDistance([], [], 5)).toEqual([]);
  });

  it('flattens a spike inside a distance window', () => {
    expect(smoothByDistance([0, 0, 9, 0, 0], [0, 1, 2, 3, 4], 2)).toEqual([0, 3, 3, 3, 0]);
  });

  it('rejects mismatched lengths and nonpositive or NaN windows', () => {
    expect(() => smoothByDistance([1], [], 2)).toThrow(RangeError);
    expect(() => smoothByDistance([1], [0], 0)).toThrow(RangeError);
    expect(() => smoothByDistance([1], [0], -1)).toThrow(RangeError);
    expect(() => smoothByDistance([1], [0], NaN)).toThrow(RangeError);
  });
});
