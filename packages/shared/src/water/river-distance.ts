import type { River } from './schema.ts';

export function createRiverLookup(
  rivers: readonly River[],
  maxM: number,
): (x: number, y: number) => number | null {
  if (!Number.isFinite(maxM) || maxM <= 0) throw new RangeError('maxM must be finite and > 0');
  type Segment = { x: number; y: number; dx: number; dy: number; length2: number; half: number };
  let cellM = maxM;
  for (const river of rivers) cellM = Math.max(cellM, maxM + river.widthM / 2);
  const grid = new Map<number, Map<number, Segment[]>>();
  for (const river of rivers) {
    const half = river.widthM / 2;
    const radius = maxM + half;
    for (let i = 1; i < river.points.length; i++) {
      const a = river.points[i - 1];
      const b = river.points[i];
      if (a === undefined || b === undefined) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const segment = { x: a.x, y: a.y, dx, dy, length2: dx * dx + dy * dy, half };
      const minX = Math.floor((Math.min(a.x, b.x) - radius) / cellM);
      const maxX = Math.floor((Math.max(a.x, b.x) + radius) / cellM);
      const minY = Math.floor((Math.min(a.y, b.y) - radius) / cellM);
      const maxY = Math.floor((Math.max(a.y, b.y) + radius) / cellM);
      // Expand each finite segment by bank width and search range once, so queries
      // need only their own cell, even for long segments and negative coordinates.
      for (let cx = minX; cx <= maxX; cx++) {
        let column = grid.get(cx);
        if (column === undefined) {
          column = new Map();
          grid.set(cx, column);
        }
        for (let cy = minY; cy <= maxY; cy++) {
          const bucket = column.get(cy);
          if (bucket === undefined) column.set(cy, [segment]);
          else bucket.push(segment);
        }
      }
    }
  }
  return (x, y) => {
    if (!Number.isFinite(x)) throw new RangeError('x must be finite');
    if (!Number.isFinite(y)) throw new RangeError('y must be finite');
    const bucket = grid.get(Math.floor(x / cellM))?.get(Math.floor(y / cellM));
    if (bucket === undefined) return null;
    let nearest = Infinity;
    for (let i = 0; i < bucket.length; i++) {
      const segment = bucket[i];
      if (segment === undefined) continue;
      const px = x - segment.x;
      const py = y - segment.y;
      const t =
        segment.length2 === 0
          ? 0
          : Math.min(1, Math.max(0, (px * segment.dx + py * segment.dy) / segment.length2));
      const distance = Math.max(
        0,
        Math.hypot(px - t * segment.dx, py - t * segment.dy) - segment.half,
      );
      if (distance < nearest) nearest = distance;
      if (nearest === 0) return 0;
    }
    return nearest <= maxM ? nearest : null;
  };
}
