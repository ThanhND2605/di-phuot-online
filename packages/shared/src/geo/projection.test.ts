import { describe, expect, it } from 'vitest';

import { createLocalProjection, haversineDistance } from './projection.ts';

describe('haversineDistance', () => {
  it('measures Hà Nội to Ho Chi Minh City within one percent of 1137 km', () => {
    const distance = haversineDistance(
      { lat: 21.0285, lon: 105.8542 },
      { lat: 10.8231, lon: 106.6297 },
    );
    expect(Math.abs(distance - 1_137_000) / 1_137_000).toBeLessThan(0.01);
  });

  it('returns zero for identical points', () => {
    const point = { lat: 23, lon: 105 };
    expect(haversineDistance(point, point)).toBe(0);
  });
});

describe('createLocalProjection', () => {
  const origin = { lat: 23, lon: 105 };

  it('places the origin at zero and round-trips nearby coordinates', () => {
    const projection = createLocalProjection(origin);
    expect(projection.origin).toBe(origin);
    expect(projection.toLocal(origin)).toEqual({ x: 0, y: 0 });

    const point = { lat: 23.123456789, lon: 105.234567891 };
    const restored = projection.toLatLon(projection.toLocal(point));
    expect(Math.abs(restored.lat - point.lat)).toBeLessThan(1e-9);
    expect(Math.abs(restored.lon - point.lon)).toBeLessThan(1e-9);
  });

  it('maps 0.01 degrees of latitude to approximately 1111.95 metres', () => {
    expect(createLocalProjection(origin).toLocal({ lat: 23.01, lon: 105 }).y).toBeCloseTo(
      1111.95,
      1,
    );
  });

  it('stays within 0.5 percent of haversine around 20 km from the origin', () => {
    const point = { lat: 23.12, lon: 105.15 };
    const local = createLocalProjection(origin).toLocal(point);
    const planar = Math.hypot(local.x, local.y);
    const spherical = haversineDistance(origin, point);
    expect(Math.abs(planar - spherical) / spherical).toBeLessThan(0.005);
  });

  it('rejects polar and NaN origins', () => {
    expect(() => createLocalProjection({ lat: 90, lon: 0 })).toThrow(RangeError);
    expect(() => createLocalProjection({ lat: NaN, lon: 0 })).toThrow(RangeError);
  });
});
