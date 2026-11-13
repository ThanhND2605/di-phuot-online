import { describe, expect, it } from 'vitest';
import { landmarks, LandmarkSchema } from './landmarks.ts';
import { haGiangRoute } from './routes.ts';
import { createLocalProjection } from '@phuot/shared';

describe('landmarks', () => {
  it('validates four unique sourced landmarks inside the route bounds', () => {
    expect(landmarks).toHaveLength(4);
    expect(new Set(landmarks.map((l) => l.id)).size).toBe(4);
    const coords = haGiangRoute.points.map((p) =>
      createLocalProjection(haGiangRoute.origin).toLatLon(p),
    );
    for (const landmark of landmarks) {
      expect(LandmarkSchema.safeParse(landmark).success).toBe(true);
      expect(landmark.source.length).toBeGreaterThan(0);
      for (const axis of ['lat', 'lon'] as const) {
        expect(landmark[axis]).toBeGreaterThanOrEqual(Math.min(...coords.map((p) => p[axis])));
        expect(landmark[axis]).toBeLessThanOrEqual(Math.max(...coords.map((p) => p[axis])));
      }
      if (landmark.stopId) {
        const stop = haGiangRoute.stops.find((s) => s.id === landmark.stopId);
        if (!stop) throw new Error(`missing stop ${landmark.stopId}`);
        expect(landmark.lat).toBe(stop.lat);
        expect(landmark.lon).toBe(stop.lon);
      }
    }
  });
  it('rejects invalid coordinates, headings, exclusions and missing source', () => {
    for (const patch of [
      { lat: 91 },
      { lon: NaN },
      { headingDeg: -1 },
      { exclusionM: 0 },
      { source: '' },
    ])
      expect(LandmarkSchema.safeParse({ ...landmarks[0], ...patch }).success).toBe(false);
  });
});
