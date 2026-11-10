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

function cornerFrameAt(points: readonly RoutePointLike[], point: RoutePointLike, maxScale: number) {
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
  const scale = Math.min(maxScale, 1 / Math.max(1e-12, dx * u.x + dy * u.y));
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

function frameAt(points: readonly RoutePointLike[], point: RoutePointLike, maxScale: number) {
  const upper = routeUpperBound(points, point.distM);
  const a = routePointAt(points, upper - 1);
  if (a.distM === point.distM) return cornerFrameAt(points, a, maxScale);
  const b = routePointAt(points, upper);
  const start = cornerFrameAt(points, a, maxScale);
  const end = cornerFrameAt(points, b, maxScale);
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

export function buildRoadRibbon(
  points: readonly RoutePointLike[],
  fromDistM: number,
  toDistM: number,
  options: { halfWidthM: number; liftM: number; maxMiterScale?: number },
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
  const anchor = { x: first.x, y: first.elevM + options.liftM, z: -first.y };
  const positions = new Float32Array(pairs * 6);
  const normals = new Float32Array(pairs * 6);
  const uvs = new Float32Array(pairs * 4);
  const indices = new Uint32Array((pairs - 1) * 6);
  const writePair = (point: RoutePointLike, pair: number) => {
    // Always use full-route neighbours, including at a chunk boundary.
    const frame = frameAt(points, point, maxScale);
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
