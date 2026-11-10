import type { Vec2 } from './projection.ts';

export function cumulativeDistances(points: readonly Vec2[]): number[] {
  const distances: number[] = [];
  let previous: Vec2 | undefined;
  let total = 0;

  for (const point of points) {
    if (previous !== undefined) {
      total += Math.hypot(point.x - previous.x, point.y - previous.y);
    }
    distances.push(total);
    previous = point;
  }

  return distances;
}

export function polylineLength(points: readonly Vec2[]): number {
  return cumulativeDistances(points).at(-1) ?? 0;
}

export function projectOntoPolyline(
  points: readonly Vec2[],
  p: Vec2,
): { segmentIndex: number; t: number; point: Vec2; distanceAlong: number; offset: number } {
  if (points.length < 2) {
    throw new RangeError('projection requires at least two polyline points');
  }

  let previous: Vec2 | undefined;
  let distanceBefore = 0;
  let best:
    | { segmentIndex: number; t: number; point: Vec2; distanceAlong: number; offset: number }
    | undefined;

  for (const [index, end] of points.entries()) {
    if (previous === undefined) {
      previous = end;
      continue;
    }

    const dx = end.x - previous.x;
    const dy = end.y - previous.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared > 0) {
      const t = Math.max(
        0,
        Math.min(1, ((p.x - previous.x) * dx + (p.y - previous.y) * dy) / lengthSquared),
      );
      const point = { x: previous.x + t * dx, y: previous.y + t * dy };
      const offset = Math.hypot(p.x - point.x, p.y - point.y);
      if (best === undefined || offset < best.offset) {
        best = {
          segmentIndex: index - 1,
          t,
          point,
          distanceAlong: distanceBefore + t * Math.sqrt(lengthSquared),
          offset,
        };
      }
      distanceBefore += Math.sqrt(lengthSquared);
    }
    // Zero-length segments cannot define a direction or a projection parameter.
    previous = end;
  }

  if (best !== undefined) return best;

  // A polyline made only of repeated points still has one well-defined nearest location.
  const point = previous;
  if (point === undefined) throw new RangeError('projection requires at least two polyline points');
  return {
    segmentIndex: 0,
    t: 0,
    point,
    distanceAlong: 0,
    offset: Math.hypot(p.x - point.x, p.y - point.y),
  };
}

export function smoothByDistance(
  values: readonly number[],
  distances: readonly number[],
  windowM: number,
): number[] {
  if (values.length !== distances.length || !(windowM > 0)) {
    throw new RangeError('smoothing requires matching lengths and a positive window');
  }

  const result: number[] = [];
  const halfWindow = windowM / 2;
  let left = 0;
  let right = 0;
  let sum = 0;

  // Each sample enters and leaves the sum once, keeping long DEM traces linear-time.
  for (const center of distances) {
    while (right < distances.length) {
      const candidateDistance = distances[right];
      const candidateValue = values[right];
      if (candidateDistance === undefined || candidateValue === undefined) {
        throw new RangeError('smoothing requires dense arrays');
      }
      if (candidateDistance > center + halfWindow) break;
      sum += candidateValue;
      right += 1;
    }
    while (left < right) {
      const candidateDistance = distances[left];
      const candidateValue = values[left];
      if (candidateDistance === undefined || candidateValue === undefined) {
        throw new RangeError('smoothing requires dense arrays');
      }
      if (candidateDistance >= center - halfWindow) break;
      sum -= candidateValue;
      left += 1;
    }
    result.push(sum / (right - left));
  }

  return result;
}
