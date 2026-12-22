import type { Vec2 } from '../geo/projection.ts';

export type Edge = readonly [Vec2, Vec2];
export type Rectangle = readonly [Vec2, Vec2, Vec2, Vec2];
interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function bounds(points: readonly Vec2[], padding = 0): Bounds {
  return {
    minX: Math.min(...points.map((p) => p.x)) - padding,
    minY: Math.min(...points.map((p) => p.y)) - padding,
    maxX: Math.max(...points.map((p) => p.x)) + padding,
    maxY: Math.max(...points.map((p) => p.y)) + padding,
  };
}

export function overlaps(a: Bounds, b: Bounds): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function rectangle(
  center: Vec2,
  heading: number,
  halfWidth: number,
  halfDepth: number,
): Rectangle {
  const c = Math.cos(heading),
    s = Math.sin(heading);
  const corner = (w: number, d: number): Vec2 => ({
    x: center.x + w * halfWidth * c + d * halfDepth * s,
    y: center.y - w * halfWidth * s + d * halfDepth * c,
  });
  return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
}

function edges([a, b, c, d]: Rectangle): readonly Edge[] {
  return [
    [a, b],
    [b, c],
    [c, d],
    [d, a],
  ];
}

function cross(a: Vec2, b: Vec2, p: Vec2): number {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
}

function contains(poly: Rectangle, p: Vec2): boolean {
  const values = edges(poly).map(([a, b]) => cross(a, b, p));
  return values.every((v) => v >= 0) || values.every((v) => v <= 0);
}

function pointEdge(p: Vec2, [a, b]: Edge): number {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

function edgeGap([a, b]: Edge, [c, d]: Edge): number {
  const abC = cross(a, b, c),
    abD = cross(a, b, d);
  const cdA = cross(c, d, a),
    cdB = cross(c, d, b);
  // Corner containment misses crossing thin rectangles and roads through a footprint.
  if (
    ((abC > 0 && abD < 0) || (abC < 0 && abD > 0)) &&
    ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0))
  )
    return 0;
  return Math.min(
    pointEdge(a, [c, d]),
    pointEdge(b, [c, d]),
    pointEdge(c, [a, b]),
    pointEdge(d, [a, b]),
  );
}

export function roadGap(poly: Rectangle, edge: Edge): number {
  if (contains(poly, edge[0]) || contains(poly, edge[1])) return 0;
  return Math.min(...edges(poly).map((side) => edgeGap(side, edge)));
}

export function rectangleGap(a: Rectangle, b: Rectangle): number {
  if (contains(a, b[0]) || contains(b, a[0])) return 0;
  return Math.min(...edges(a).flatMap((u) => edges(b).map((v) => edgeGap(u, v))));
}

export function circleDistance(poly: Rectangle, center: Vec2): number {
  return contains(poly, center)
    ? 0
    : Math.min(...edges(poly).map((edge) => pointEdge(center, edge)));
}

export function roadIndex(roads: readonly { points: readonly Vec2[] }[]): (area: Bounds) => Edge[] {
  const cellM = 64;
  const cells = new Map<string, Edge[]>();
  const visit = (area: Bounds, fn: (key: string) => void): void => {
    for (let x = Math.floor(area.minX / cellM); x <= Math.floor(area.maxX / cellM); x++)
      for (let y = Math.floor(area.minY / cellM); y <= Math.floor(area.maxY / cellM); y++)
        fn(`${x},${y}`);
  };
  for (const road of roads) {
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1],
        b = road.points[i];
      if (a === undefined || b === undefined) continue;
      const edge: Edge = [a, b];
      visit(bounds(edge), (key) => {
        const bucket = cells.get(key);
        if (bucket) bucket.push(edge);
        else cells.set(key, [edge]);
      });
    }
  }
  // Index the complete edge bounds so long edges cannot slip between sampled cells.
  return (area) => {
    const found = new Set<Edge>();
    visit(area, (key) => {
      for (const edge of cells.get(key) ?? []) if (overlaps(area, bounds(edge))) found.add(edge);
    });
    return [...found];
  };
}
