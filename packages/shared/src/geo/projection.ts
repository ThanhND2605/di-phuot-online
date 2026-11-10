export interface LatLon {
  lat: number;
  lon: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export const EARTH_RADIUS_M = 6_371_008.8;

const RADIANS_PER_DEGREE = Math.PI / 180;

export function haversineDistance(a: LatLon, b: LatLon): number {
  const latA = a.lat * RADIANS_PER_DEGREE;
  const latB = b.lat * RADIANS_PER_DEGREE;
  const deltaLat = (b.lat - a.lat) * RADIANS_PER_DEGREE;
  const deltaLon = (b.lon - a.lon) * RADIANS_PER_DEGREE;
  const h =
    Math.sin(deltaLat / 2) ** 2 + Math.cos(latA) * Math.cos(latB) * Math.sin(deltaLon / 2) ** 2;

  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

export function createLocalProjection(origin: LatLon): {
  origin: LatLon;
  toLocal(p: LatLon): Vec2;
  toLatLon(v: Vec2): LatLon;
} {
  if (Number.isNaN(origin.lat) || origin.lat < -85 || origin.lat > 85) {
    throw new RangeError('projection origin latitude must be between -85 and 85 degrees');
  }

  const latitudeScale = EARTH_RADIUS_M * RADIANS_PER_DEGREE;
  const longitudeScale = latitudeScale * Math.cos(origin.lat * RADIANS_PER_DEGREE);

  // Equirectangular is simple and exactly invertible here; its distortion stays small within ~50 km.
  return {
    origin,
    toLocal(p): Vec2 {
      return {
        x: (p.lon - origin.lon) * longitudeScale,
        y: (p.lat - origin.lat) * latitudeScale,
      };
    },
    toLatLon(v): LatLon {
      return {
        lat: origin.lat + v.y / latitudeScale,
        lon: origin.lon + v.x / longitudeScale,
      };
    },
  };
}
