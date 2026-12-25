import type { Vec2 } from '../geo/projection.ts';
import type { RoadNetwork } from '../network/schema.ts';
import { bounds, roadIndex } from '../poi/building-geometry.ts';
import { obstacleDistanceM } from '../ride/obstacles.ts';
import type { Obstacle } from '../ride/obstacles.ts';

export interface LegQuery {
  track: readonly Vec2[];
  segmentId: string;
  distM: number;
  /** Clearance from every road. */
  clearM: number;
  /** Larger clearance from any road further than windowM away along the leg itself. */
  otherLegM: number;
  windowM: number;
}

function edgeDistance(p: Vec2, a: Vec2, b: Vec2, fromT: number, toT: number): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared;
  const inside = Math.max(fromT, Math.min(toT, t));
  return Math.hypot(p.x - a.x - inside * dx, p.y - a.y - inside * dy);
}

/** Answers whether a track keeps its distance from its own leg and from every other one. */
export function createLegClearance(network: RoadNetwork): (query: LegQuery) => boolean {
  const query = roadIndex(network.segments);
  // The shared index returns bare edges; its vertices are the route points themselves.
  const owners = new Map<Vec2, { segmentId: string; distM: number }>();
  for (const { id, points } of network.segments) {
    for (const point of points) owners.set(point, { segmentId: id, distM: point.distM });
  }
  return ({ track, segmentId, distM, clearM, otherLegM, windowM }) => {
    const lowM = distM - windowM;
    const highM = distM + windowM;
    for (const [a, b] of query(bounds(track, Math.max(clearM, otherLegM)))) {
      const from = owners.get(a);
      const to = owners.get(b);
      if (!from || !to) continue;
      // Sparse edges can be both the own leg and, further along, the other side of a hairpin.
      const spanM = to.distM - from.distM;
      const own = from.segmentId === segmentId;
      const before = own ? Math.min(1, (lowM - from.distM) / spanM) : 1;
      const after = Math.max(0, (highM - from.distM) / spanM);
      for (const p of track) {
        if (edgeDistance(p, a, b, 0, 1) < clearM) return false;
        if (before > 0 && edgeDistance(p, a, b, 0, before) < otherLegM) return false;
        if (own && after < 1 && edgeDistance(p, a, b, after, 1) < otherLegM) return false;
      }
    }
    return true;
  };
}

const CELL_M = 32;

/** Distance queries over the obstacles whose bounds come within reachM of a point. */
export function createObstacleClearance(
  obstacles: readonly Obstacle[],
): (track: readonly Vec2[], clearM: number) => boolean {
  const cells = new Map<string, Obstacle[]>();
  const visit = (points: readonly Vec2[], padM: number, fn: (key: string) => void): void => {
    const area = bounds(points, padM);
    for (let x = Math.floor(area.minX / CELL_M); x <= Math.floor(area.maxX / CELL_M); x++) {
      for (let y = Math.floor(area.minY / CELL_M); y <= Math.floor(area.maxY / CELL_M); y++) {
        fn(`${x},${y}`);
      }
    }
  };
  for (const obstacle of obstacles) {
    const reachM =
      obstacle.shape === 'circle'
        ? obstacle.radiusM
        : Math.hypot(obstacle.halfWidthM, obstacle.halfLengthM);
    visit([obstacle], reachM, (key) => {
      const bucket = cells.get(key);
      if (bucket) bucket.push(obstacle);
      else cells.set(key, [obstacle]);
    });
  }
  return (track, clearM) => {
    const near = new Set<Obstacle>();
    visit(track, clearM, (key) => {
      for (const obstacle of cells.get(key) ?? []) near.add(obstacle);
    });
    for (const obstacle of near) {
      if (track.some((p) => obstacleDistanceM(obstacle, p.x, p.y) < clearM)) return false;
    }
    return true;
  };
}
