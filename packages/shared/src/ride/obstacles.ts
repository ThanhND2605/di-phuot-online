export type ObstacleKind = 'tree' | 'house' | 'rock' | 'terrace' | 'corn';

export type Obstacle =
  | { shape: 'circle'; kind: ObstacleKind; x: number; y: number; radiusM: number }
  | {
      shape: 'box';
      kind: ObstacleKind;
      x: number;
      y: number;
      halfWidthM: number;
      halfLengthM: number;
      // Length: (sin h, cos h); width: (cos h, -sin h).
      headingRad: number;
    };

export const BIKE_RADIUS_M = 0.5;
export const CORN_MAX_SPEED_MPS = 12 / 3.6;

export const isSolidObstacle = (kind: ObstacleKind): boolean => kind !== 'corn';

type Contact = { t: number; normalX: number; normalY: number };

function validateObstacle(obstacle: Obstacle): void {
  const validShape =
    obstacle.shape === 'circle'
      ? Number.isFinite(obstacle.radiusM) && obstacle.radiusM > 0
      : Number.isFinite(obstacle.halfWidthM) &&
        obstacle.halfWidthM > 0 &&
        Number.isFinite(obstacle.halfLengthM) &&
        obstacle.halfLengthM > 0 &&
        Number.isFinite(obstacle.headingRad);
  if (!Number.isFinite(obstacle.x) || !Number.isFinite(obstacle.y) || !validShape) {
    throw new RangeError('Invalid obstacle geometry');
  }
}

// Entry root only: callers exclude initial containment before sweeping.
function sweepCircle(x: number, y: number, dx: number, dy: number, radius: number): Contact | null {
  const length = Math.hypot(dx, dy);
  const ux = dx / length;
  const uy = dy / length;
  const along = x * ux + y * uy;
  if (along >= 0) return null;
  // Perpendicular distance avoids subtracting two large squared distances.
  const perpendicular = x * uy - y * ux;
  const discriminant = radius * radius - perpendicular * perpendicular;
  if (discriminant < 0) return null;
  const t = (-along - Math.sqrt(discriminant)) / length;
  if (t < 0 || t > 1) return null;
  const nx = x + t * dx;
  const ny = y + t * dy;
  const norm = Math.hypot(nx, ny);
  return { t, normalX: nx / norm, normalY: ny / norm };
}

/** In the box's own frame, x across and y along; null when it starts within reach. */
export function sweepBox(
  box: { halfWidthM: number; halfLengthM: number },
  x: number,
  y: number,
  dx: number,
  dy: number,
  r = BIKE_RADIUS_M,
): Contact | null {
  const w = box.halfWidthM;
  const l = box.halfLengthM;
  if (Math.hypot(Math.max(Math.abs(x) - w, 0), Math.max(Math.abs(y) - l, 0)) <= r) {
    return null;
  }
  let best: Contact | null = null;
  // The Minkowski boundary consists of four finite faces and four quarter circles;
  // expanding the box's slabs alone would falsely collide at square corners.
  for (const sign of [-1, 1]) {
    if (dx * sign < 0) {
      const t = (sign * (w + r) - x) / dx;
      if (t >= 0 && t <= 1 && Math.abs(y + t * dy) <= l) {
        best = { t, normalX: sign, normalY: 0 };
      }
    }
    if (dy * sign < 0) {
      const t = (sign * (l + r) - y) / dy;
      if (t >= 0 && t <= 1 && Math.abs(x + t * dx) <= w && (!best || t < best.t)) {
        best = { t, normalX: 0, normalY: sign };
      }
    }
    for (const otherSign of [-1, 1]) {
      const hit = sweepCircle(x - sign * w, y - otherSign * l, dx, dy, r);
      if (
        hit &&
        hit.normalX * sign >= 0 &&
        hit.normalY * otherSign >= 0 &&
        (!best || hit.t < best.t)
      ) {
        best = hit;
      }
    }
  }
  return best;
}

export function sweepObstacles(
  obstacles: readonly Obstacle[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): (Contact & { obstacle: Obstacle }) | null {
  if (![x0, y0, x1, y1].every(Number.isFinite)) {
    throw new RangeError('Invalid sweep coordinates');
  }
  const dx = x1 - x0;
  const dy = y1 - y0;
  let best: (Contact & { obstacle: Obstacle }) | null = null;
  for (const obstacle of obstacles) {
    validateObstacle(obstacle);
    if (!isSolidObstacle(obstacle.kind) || (dx === 0 && dy === 0)) continue;
    const x = x0 - obstacle.x;
    const y = y0 - obstacle.y;
    let hit: Contact | null;
    if (obstacle.shape === 'circle') {
      const radius = obstacle.radiusM + BIKE_RADIUS_M;
      if (Math.hypot(x, y) <= radius) continue;
      hit = sweepCircle(x, y, dx, dy, radius);
    } else {
      const c = Math.cos(obstacle.headingRad);
      const s = Math.sin(obstacle.headingRad);
      hit = sweepBox(obstacle, x * c - y * s, x * s + y * c, dx * c - dy * s, dx * s + dy * c);
      if (hit) {
        hit = {
          t: hit.t,
          normalX: hit.normalX * c + hit.normalY * s,
          normalY: -hit.normalX * s + hit.normalY * c,
        };
      }
    }
    if (hit && (!best || hit.t < best.t)) best = { ...hit, obstacle };
  }
  return best;
}

export function insideObstacle(obstacle: Obstacle, x: number, y: number): boolean {
  validateObstacle(obstacle);
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new RangeError('Invalid footprint coordinates');
  }
  const dx = x - obstacle.x;
  const dy = y - obstacle.y;
  if (obstacle.shape === 'circle') return Math.hypot(dx, dy) <= obstacle.radiusM;
  const c = Math.cos(obstacle.headingRad);
  const s = Math.sin(obstacle.headingRad);
  return (
    Math.abs(dx * c - dy * s) <= obstacle.halfWidthM &&
    Math.abs(dx * s + dy * c) <= obstacle.halfLengthM
  );
}

/** Distance from a point to the footprint; 0 anywhere inside it. */
export function obstacleDistanceM(obstacle: Obstacle, x: number, y: number): number {
  validateObstacle(obstacle);
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new RangeError('Invalid footprint coordinates');
  }
  const dx = x - obstacle.x;
  const dy = y - obstacle.y;
  if (obstacle.shape === 'circle') return Math.max(0, Math.hypot(dx, dy) - obstacle.radiusM);
  const c = Math.cos(obstacle.headingRad);
  const s = Math.sin(obstacle.headingRad);
  return Math.hypot(
    Math.max(0, Math.abs(dx * c - dy * s) - obstacle.halfWidthM),
    Math.max(0, Math.abs(dx * s + dy * c) - obstacle.halfLengthM),
  );
}
