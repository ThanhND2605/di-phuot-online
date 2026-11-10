// Local (x east, y north, metres) -> world (X = x, Y = elevation up, Z = -y).
// Every mesh uses positions relative to its world anchor to preserve Float32 precision.

export interface RoutePointLike {
  x: number;
  y: number;
  elevM: number;
  distM: number;
}

export interface RouteSample extends RoutePointLike {
  // Clockwise from north: atan2(dx, dy).
  headingRad: number;
}

export const ROUTE_CHUNK_LENGTH_M = 500;

// Route data is ordered by distM; only the local duplicate run needs inspection.
export function routePointAt(points: readonly RoutePointLike[], index: number): RoutePointLike {
  const point = points[index];
  if (point === undefined) throw new RangeError('missing route point');
  return point;
}

export function routeUpperBound(points: readonly RoutePointLike[], distM: number): number {
  let low = 0;
  let high = points.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (routePointAt(points, mid).distM <= distM) low = mid + 1;
    else high = mid;
  }
  return low;
}

export function sampleRouteAt(points: readonly RoutePointLike[], distM: number): RouteSample {
  if (!Number.isFinite(distM)) throw new RangeError('distance must be finite');
  const first = routePointAt(points, 0);
  const last = routePointAt(points, points.length - 1);
  const d = Math.max(first.distM, Math.min(last.distM, distM));
  let end = routeUpperBound(points, d);
  let start = end - 1;
  if (end === points.length) {
    end = points.length - 1;
    start = end - 1;
    while (start >= 0 && routePointAt(points, start).distM === last.distM) start -= 1;
  }
  if (start < 0) return { ...first, distM: d, headingRad: 0 };
  const a = routePointAt(points, start);
  const b = routePointAt(points, end);
  const t = (d - a.distM) / (b.distM - a.distM);
  return {
    x: a.x + t * (b.x - a.x),
    y: a.y + t * (b.y - a.y),
    elevM: a.elevM + t * (b.elevM - a.elevM),
    distM: d,
    headingRad: Math.atan2(b.x - a.x, b.y - a.y),
  };
}

export function chunkCount(lengthM: number): number {
  if (!Number.isFinite(lengthM) || lengthM < 0) throw new RangeError('invalid route length');
  return Math.max(1, Math.ceil(lengthM / ROUTE_CHUNK_LENGTH_M));
}

export function chunkRange(index: number, lengthM: number): { fromDistM: number; toDistM: number } {
  if (!Number.isInteger(index) || index < 0 || index >= chunkCount(lengthM)) {
    throw new RangeError('invalid chunk index');
  }
  return {
    fromDistM: index * ROUTE_CHUNK_LENGTH_M,
    toDistM: Math.min((index + 1) * ROUTE_CHUNK_LENGTH_M, lengthM),
  };
}

export function chunksInRange(distM: number, rangeM: number, lengthM: number): number[] {
  const count = chunkCount(lengthM);
  if (!Number.isFinite(distM) || !Number.isFinite(rangeM) || rangeM < 0)
    throw new RangeError('invalid visibility range');
  if (distM + rangeM < 0 || distM - rangeM > lengthM) return [];
  // Closed intervals include the preceding chunk at an exact shared boundary.
  const first = Math.max(0, Math.ceil((distM - rangeM) / ROUTE_CHUNK_LENGTH_M) - 1);
  const last = Math.min(count - 1, Math.floor((distM + rangeM) / ROUTE_CHUNK_LENGTH_M));
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}
