import { describe, expect, it } from 'vitest';

import haGiangJson from '../routes/ha-giang.json';
import { haGiangRoute } from './routes.ts';

function pointAt(index: number): (typeof haGiangRoute.points)[number] {
  const point = haGiangRoute.points[index];
  if (!point) throw new Error(`Missing Ha Giang point ${index}`);
  return point;
}

describe('smoothed Ha Giang route acceptance', () => {
  it('preserves the original route length, endpoints and all stop kilometre markers', () => {
    expect(haGiangRoute.lengthM).toBe(haGiangJson.lengthM);
    expect(haGiangRoute.points[0]).toEqual(haGiangJson.points[0]);
    expect(haGiangRoute.points.at(-1)).toEqual(haGiangJson.points.at(-1));
    expect(haGiangRoute.stops.map(({ id, distM }) => ({ id, distM }))).toEqual(
      haGiangJson.stops.map(({ id, distM }) => ({ id, distM })),
    );
  });

  it('densifies the original JSON route without exceeding 60,000 points', () => {
    expect(haGiangRoute.points.length).toBeGreaterThan(haGiangJson.points.length);
    expect(haGiangRoute.points.length).toBeLessThanOrEqual(60_000);
  });

  it('contains every original x, y and distM exactly in order with strictly increasing distances', () => {
    let cursor = 0;
    for (const original of haGiangJson.points) {
      while (cursor < haGiangRoute.points.length && pointAt(cursor).distM < original.distM)
        cursor += 1;
      const actual = pointAt(cursor);
      expect({ x: actual.x, y: actual.y, distM: actual.distM }).toEqual({
        x: original.x,
        y: original.y,
        distM: original.distM,
      });
      cursor += 1;
    }
    for (let i = 1; i < haGiangRoute.points.length; i += 1) {
      expect(pointAt(i).distM).toBeGreaterThan(pointAt(i - 1).distM);
    }
  });

  it('limits every consecutive turn to 2 degrees and every segment to 10 metres', () => {
    // Track maxima so this assertion examines the entire 5,327-point source route on failure.
    let maxTurnDeg = 0;
    let maxSegmentM = 0;
    for (let i = 1; i < haGiangRoute.points.length; i += 1) {
      const a = pointAt(i - 1);
      const b = pointAt(i);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const segmentM = Math.hypot(dx, dy);
      expect(segmentM).toBeGreaterThan(0);
      maxSegmentM = Math.max(maxSegmentM, segmentM);
      if (i < 2) continue;
      const previous = pointAt(i - 2);
      const ux = a.x - previous.x;
      const uy = a.y - previous.y;
      const turnDeg = (Math.abs(Math.atan2(ux * dy - uy * dx, ux * dx + uy * dy)) * 180) / Math.PI;
      maxTurnDeg = Math.max(maxTurnDeg, turnDeg);
    }
    expect(maxTurnDeg).toBeLessThanOrEqual(2 + 1e-6);
    expect(maxSegmentM).toBeLessThanOrEqual(10 + 1e-6);
  });
});
