// Local (x east, y north, metres) -> world (X = x, Y = elevation up, Z = -y).
// Every mesh uses positions relative to its world anchor to preserve Float32 precision.

import { routePointAt, routeUpperBound, sampleRouteAt } from './route-sampling.ts';
import type { RoutePointLike } from './route-sampling.ts';

export interface MeshData {
  anchor: { x: number; y: number; z: number };
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

function cornerFrameAt(
  points: readonly RoutePointLike[],
  point: RoutePointLike,
  maxScale: number,
  reachAt: (index: number) => number,
) {
  const upper = routeUpperBound(points, point.distM);
  const atCorner = routePointAt(points, Math.max(0, upper - 1)).distM === point.distM;
  let before = upper - 1;
  if (atCorner) {
    while (before >= 0 && routePointAt(points, before).distM === point.distM) before -= 1;
  }
  const a = before >= 0 ? routePointAt(points, before) : point;
  const b = upper < points.length ? routePointAt(points, upper) : point;
  const inLength = Math.hypot(point.x - a.x, point.y - a.y);
  const outLength = Math.hypot(b.x - point.x, b.y - point.y);
  const incoming =
    inLength > 0
      ? {
          x: (point.x - a.x) / inLength,
          y: (point.y - a.y) / inLength,
          slope: (point.elevM - a.elevM) / inLength,
        }
      : undefined;
  const outgoing =
    outLength > 0
      ? {
          x: (b.x - point.x) / outLength,
          y: (b.y - point.y) / outLength,
          slope: (b.elevM - point.elevM) / outLength,
        }
      : undefined;
  const u = incoming ?? outgoing ?? { x: 0, y: 1, slope: 0 };
  const v = outgoing ?? u;
  const length = Math.hypot(u.x + v.x, u.y + v.y);
  const dx = length > 1e-12 ? (u.x + v.x) / length : u.x;
  const dy = length > 1e-12 ? (u.y + v.y) / length : u.y;
  // Hairpins approach an infinite miter; cap the extension to keep the ribbon bounded.
  // Reserve space on both sides of short connectors. Propagate the bound to
  // their neighbouring stations too: shortening only the miter leaves the
  // two incident boundary segments crossing farther back along the branches.
  let reach = Infinity;
  const station = Math.max(0, upper - 1);
  for (let i = Math.max(1, station - 1); i <= Math.min(points.length - 1, station + 2); i++) {
    reach = Math.min(reach, reachAt(i));
  }
  const scale = Math.min(reach, maxScale, 1 / Math.max(1e-12, dx * u.x + dy * u.y));
  const slope = (u.slope + v.slope) / 2;
  const norm = Math.hypot(slope, 1);
  return {
    x: -dy * scale,
    y: dx * scale,
    nx: (-dx * slope) / norm,
    ny: 1 / norm,
    nz: (dy * slope) / norm,
  };
}

function frameAt(
  points: readonly RoutePointLike[],
  point: RoutePointLike,
  corner: (point: RoutePointLike) => ReturnType<typeof cornerFrameAt>,
) {
  const upper = routeUpperBound(points, point.distM);
  const a = routePointAt(points, upper - 1);
  if (a.distM === point.distM) return corner(a);
  const b = routePointAt(points, upper);
  const start = corner(a);
  const end = corner(b);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const startSign = -dy * start.x + dx * start.y < 0 ? -1 : 1;
  const endSign = -dy * end.x + dx * end.y < 0 ? -1 : 1;
  const t = (point.distM - a.distM) / (b.distM - a.distM);
  // Slice the full-route ribbon, including its interpolated miter offsets. Using
  // a segment normal here creates a fold when a corner is centimetres from a seam.
  const nx = start.nx + t * (end.nx - start.nx);
  const ny = start.ny + t * (end.ny - start.ny);
  const nz = start.nz + t * (end.nz - start.nz);
  const length = Math.hypot(nx, ny, nz);
  return {
    x: start.x * startSign * (1 - t) + end.x * endSign * t,
    y: start.y * startSign * (1 - t) + end.y * endSign * t,
    nx: nx / length,
    ny: ny / length,
    nz: nz / length,
  };
}

function componentAt(values: Float32Array, index: number): number {
  const value = values[index];
  if (value === undefined) throw new RangeError('missing ribbon component');
  return value;
}

// A builder owns its cache for one construction pass; route arrays may be mutable
// between passes, so no cached frame survives in a module-level route cache.
export function createRoadRibbonBuilder(
  points: readonly RoutePointLike[],
  options: {
    halfWidthM: number;
    liftM: number;
    maxMiterScale?: number;
    anchor?: MeshData['anchor'];
  },
) {
  const maxScale = options.maxMiterScale ?? 2;
  const reaches = new Map<number, number>();
  const computeReach = (i: number) => {
    const p = routePointAt(points, i - 1);
    const q = routePointAt(points, i);
    const span = Math.hypot(q.x - p.x, q.y - p.y);
    if (span > 0) {
      const directions = [i - 1, i].map((j) => {
        const at = routePointAt(points, j);
        const prev = routePointAt(points, Math.max(0, j - 1));
        const next = routePointAt(points, Math.min(points.length - 1, j + 1));
        const inLength = Math.hypot(at.x - prev.x, at.y - prev.y);
        const outLength = Math.hypot(next.x - at.x, next.y - at.y);
        const ux = inLength > 0 ? (at.x - prev.x) / inLength : (next.x - at.x) / outLength;
        const uy = inLength > 0 ? (at.y - prev.y) / inLength : (next.y - at.y) / outLength;
        const vx = outLength > 0 ? (next.x - at.x) / outLength : ux;
        const vy = outLength > 0 ? (next.y - at.y) / outLength : uy;
        const sum = Math.hypot(ux + vx, uy + vy);
        return {
          x: sum > 1e-12 ? (ux + vx) / sum : ux,
          y: sum > 1e-12 ? (uy + vy) / sum : uy,
          sharp: Math.max(0, 2 * (1 - ux * vx - uy * vy)),
        };
      });
      const a = directions[0];
      const b = directions[1];
      if (!a || !b) throw new RangeError('missing ribbon direction');
      // For offsets w*sA*nA and w*sB*nB, the two triangle areas
      // contain span*cosA - w*sB*sin(turn) and span*cosB - w*sA*sin(turn).
      // Bound both scales by the smaller zero-area root. Unlike a curvature
      // averaged across incident lengths, this uses this connector's actual
      // bisector rotation and stays valid when the sampling steps differ.
      const sine = Math.abs(a.x * b.y - a.y * b.x);
      const projection = Math.min(
        Math.abs(a.x * (q.x - p.x) + a.y * (q.y - p.y)),
        Math.abs(b.x * (q.x - p.x) + b.y * (q.y - p.y)),
      );
      const curvatureReach = sine > 1e-12 ? projection / (options.halfWidthM * sine) : Infinity;
      // Preserve the additional sharp-turn guard for the nonadjacent branch
      // edges. The triangle bound alone only controls adjacent sections.
      const branchReach = span / (options.halfWidthM * Math.max(a.sharp, b.sharp));
      // Keep a 10% margin from a degenerate triangle, including Float32 storage.
      return 0.9 * Math.min(curvatureReach, branchReach);
    }
    return Infinity;
  };
  const reachAt = (i: number) => {
    let reach = reaches.get(i);
    if (reach === undefined) {
      reach = computeReach(i);
      reaches.set(i, reach);
    }
    return reach;
  };
  const frames = new Map<RoutePointLike, ReturnType<typeof cornerFrameAt>>();
  const corner = (point: RoutePointLike) => {
    let frame = frames.get(point);
    if (!frame) {
      frame = cornerFrameAt(points, point, maxScale, reachAt);
      frames.set(point, frame);
    }
    return frame;
  };
  return (fromDistM: number, toDistM: number): MeshData =>
    buildRibbon(points, fromDistM, toDistM, options, corner);
}

export function buildRoadRibbon(
  points: readonly RoutePointLike[],
  fromDistM: number,
  toDistM: number,
  options: {
    halfWidthM: number;
    liftM: number;
    maxMiterScale?: number;
    anchor?: MeshData['anchor'];
  },
): MeshData {
  return createRoadRibbonBuilder(points, options)(fromDistM, toDistM);
}

function buildRibbon(
  points: readonly RoutePointLike[],
  fromDistM: number,
  toDistM: number,
  options: {
    halfWidthM: number;
    liftM: number;
    maxMiterScale?: number;
    anchor?: MeshData['anchor'];
  },
  corner: (point: RoutePointLike) => ReturnType<typeof cornerFrameAt>,
): MeshData {
  const maxScale = options.maxMiterScale ?? 2;
  if (
    points.length < 2 ||
    !Number.isFinite(fromDistM) ||
    !Number.isFinite(toDistM) ||
    fromDistM < routePointAt(points, 0).distM ||
    toDistM > routePointAt(points, points.length - 1).distM ||
    fromDistM >= toDistM ||
    !Number.isFinite(options.halfWidthM) ||
    options.halfWidthM <= 0 ||
    !Number.isFinite(options.liftM) ||
    !Number.isFinite(maxScale) ||
    maxScale <= 0
  )
    throw new RangeError('invalid ribbon interval or dimensions');
  const first = sampleRouteAt(points, fromDistM);
  const last = sampleRouteAt(points, toDistM);
  const begin = routeUpperBound(points, fromDistM);
  const end = routeUpperBound(points, toDistM);
  let pairs = 2;
  let previousDist = fromDistM;
  for (let i = begin; i < end; i += 1) {
    const d = routePointAt(points, i).distM;
    if (d > previousDist && d < toDistM) {
      pairs += 1;
      previousDist = d;
    }
  }
  const anchor = options.anchor ?? { x: first.x, y: first.elevM + options.liftM, z: -first.y };
  const positions = new Float32Array(pairs * 6);
  const normals = new Float32Array(pairs * 6);
  const uvs = new Float32Array(pairs * 4);
  const indices = new Uint32Array((pairs - 1) * 6);
  const writePair = (point: RoutePointLike, pair: number) => {
    // Always use full-route neighbours, including at a chunk boundary.
    const frame = frameAt(points, point, corner);
    for (let side = 0; side < 2; side += 1) {
      const sign = side === 0 ? 1 : -1;
      const index = pair * 6 + side * 3;
      positions[index] = point.x - anchor.x + sign * options.halfWidthM * frame.x;
      positions[index + 1] = point.elevM + options.liftM - anchor.y;
      positions[index + 2] = -point.y - anchor.z - sign * options.halfWidthM * frame.y;
      normals.set([frame.nx, frame.ny, frame.nz], index);
      uvs[pair * 4 + side * 2] = side;
      uvs[pair * 4 + side * 2 + 1] = (point.distM - fromDistM) / (2 * options.halfWidthM);
    }
  };
  writePair(first, 0);
  let pair = 1;
  previousDist = fromDistM;
  for (let i = begin; i < end; i += 1) {
    const point = routePointAt(points, i);
    if (point.distM > previousDist && point.distM < toDistM) {
      writePair(point, pair++);
      previousDist = point.distM;
    }
  }
  writePair(last, pair);
  for (let i = 0; i < pairs - 1; i += 1) {
    const a = i * 2;
    const center = (pair: number, axis: number) =>
      (componentAt(positions, pair * 6 + axis) + componentAt(positions, pair * 6 + 3 + axis)) / 2;
    const dx = center(i + 1, 0) - center(i, 0);
    const dz = center(i + 1, 2) - center(i, 2);
    const reversed = (pair: number) => {
      const offsetX = componentAt(positions, pair * 6) - center(pair, 0);
      const offsetZ = componentAt(positions, pair * 6 + 2) - center(pair, 2);
      return offsetX * dz - offsetZ * dx < 0;
    };
    // At an exact retraced U-turn the shared pair's left/right roles reverse.
    // Reconnect by geometric side for each segment, avoiding a bow-tie quad;
    // changing triangle winding alone would leave the overlapping geometry.
    const left = a + (reversed(i) ? 1 : 0);
    const right = a + (reversed(i) ? 0 : 1);
    const nextLeft = a + 2 + (reversed(i + 1) ? 1 : 0);
    const nextRight = a + 2 + (reversed(i + 1) ? 0 : 1);
    indices.set([left, right, nextLeft, right, nextRight, nextLeft], i * 6);
  }
  return { anchor, positions, normals, uvs, indices };
}
