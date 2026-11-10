import type { Vec2 } from './projection.ts';

export function simplifyDouglasPeucker<T extends Vec2>(
  points: readonly T[],
  tolerance: number,
): T[] {
  if (Number.isNaN(tolerance) || tolerance < 0) {
    throw new RangeError('simplification tolerance must be non-negative');
  }
  if (points.length < 3) return [...points];

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  const toleranceSquared = tolerance * tolerance;

  // A stack avoids call-stack overflow for long OSM routes with tens of thousands of points.
  while (stack.length > 0) {
    const range = stack.pop();
    if (range === undefined) break;
    const [start, end] = range;
    const a = points[start];
    const b = points[end];
    if (a === undefined || b === undefined) continue;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    let farthestIndex = -1;
    let farthestDistanceSquared = toleranceSquared;

    for (let index = start + 1; index < end; index += 1) {
      const point = points[index];
      if (point === undefined) continue;
      const t =
        lengthSquared === 0
          ? 0
          : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
      const offsetX = point.x - (a.x + t * dx);
      const offsetY = point.y - (a.y + t * dy);
      const distanceSquared = offsetX * offsetX + offsetY * offsetY;
      if (distanceSquared > farthestDistanceSquared) {
        farthestDistanceSquared = distanceSquared;
        farthestIndex = index;
      }
    }

    if (farthestIndex >= 0) {
      keep[farthestIndex] = 1;
      stack.push([start, farthestIndex], [farthestIndex, end]);
    }
  }

  return points.filter((_, index) => keep[index] === 1);
}
