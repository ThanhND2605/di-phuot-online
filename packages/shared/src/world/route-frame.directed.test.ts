import { expect, it } from 'vitest';
import {
  directedSampleAt,
  routeFrameAt,
  routeHeadingAt,
  sampleAlongDirection,
  sampleRouteAt,
  uTurn,
} from '../index.ts';

for (const bend of [0, 0.02, -0.02]) {
  for (const heading of [0, Math.PI - 0.01, -Math.PI + 0.01]) {
    const points = Array.from({ length: 101 }, (_, d) => ({
      x: bend ? (Math.cos(heading) - Math.cos(heading + bend * d)) / bend : Math.sin(heading) * d,
      y: bend ? (Math.sin(heading + bend * d) - Math.sin(heading)) / bend : Math.cos(heading) * d,
      elevM: d * 0.1,
      distM: d,
    }));
    it(`preserves geometry and reverses the frame: bend ${bend}, heading ${heading}`, () => {
      const forward = directedSampleAt(points, 50, 1);
      const reverse = directedSampleAt(points, 50, -1);
      expect(forward).toEqual({
        ...sampleRouteAt(points, 50),
        ...routeFrameAt(points, 50),
        headingRad: routeHeadingAt(points, 50),
      });
      expect(reverse.x).toBe(forward.x);
      expect(reverse.y).toBe(forward.y);
      expect(reverse.elevM).toBe(forward.elevM);
      expect(reverse.grade).toBe(-forward.grade);
      expect(reverse.curvaturePerM).toBe(-forward.curvaturePerM);
      expect(reverse.headingRad).toBeGreaterThan(-Math.PI);
      expect(reverse.headingRad).toBeLessThanOrEqual(Math.PI);
      expect(Math.cos(reverse.headingRad)).toBeCloseTo(-Math.cos(forward.headingRad), 14);
      expect(Math.sin(reverse.headingRad)).toBeCloseTo(-Math.sin(forward.headingRad), 14);
      for (const dir of [1, -1] as const) {
        const sample = directedSampleAt(points, 50, dir);
        const h = sample.headingRad;
        // In east/north coordinates, right is clockwise: forward cross offset is negative.
        expect(Math.sin(h) * -Math.sin(h) - Math.cos(h) * Math.cos(h)).toBeCloseTo(-1);
        const turned = uTurn({ segmentId: 'test', distM: 50, dir });
        const other = directedSampleAt(points, turned.distM, turned.dir);
        expect(sample.x + Math.cos(h) * 2).toBeCloseTo(
          other.x + Math.cos(other.headingRad) * -2,
          12,
        );
        expect(-sample.y + Math.sin(h) * 2).toBeCloseTo(
          -other.y + Math.sin(other.headingRad) * -2,
          12,
        );
      }
    });
    it(`clamps signed travel offsets: ${bend}, ${heading}`, () => {
      for (const dir of [1, -1] as const) {
        expect(sampleAlongDirection(points, 50, dir, 200).distM).toBe(dir === 1 ? 100 : 0);
        expect(sampleAlongDirection(points, 50, dir, -200).distM).toBe(dir === 1 ? 0 : 100);
        expect(sampleAlongDirection(points, 50, dir, 10).distM).toBe(50 + dir * 10);
      }
    });
  }
}
