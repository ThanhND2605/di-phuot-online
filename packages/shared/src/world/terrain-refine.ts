import {
  TERRAIN_GRID_SIZE,
  TERRAIN_GRID_STEP_M,
  TERRAIN_TILE_SIZE_M,
  tileOrigin,
} from '../terrain/tiles.ts';
import type { TerrainTile } from '../terrain/tiles.ts';
import type { MeshData } from './road-ribbon.ts';
import { createTerrainCarver } from './terrain-carve.ts';
import type { TerrainCarveOptions } from './terrain-mesh.ts';

export interface RefineOptions {
  refineRadiusM: number;
  maxDepth: number;
}

/** How far from a road its dusty shoulder and trodden ground can reach. */
export const ROAD_PROXIMITY_REACH_M = 16;

export interface TerrainMeshData extends MeshData {
  /** Per vertex: 1 on a road's centre line, falling evenly to 0 at ROAD_PROXIMITY_REACH_M. */
  nearRoad: Float32Array;
}

export function buildRefinedTerrainTileMesh(
  tile: TerrainTile,
  carve: TerrainCarveOptions,
  refine: RefineOptions,
): TerrainMeshData {
  if (
    !Number.isFinite(refine.refineRadiusM) ||
    refine.refineRadiusM < 0 ||
    !Number.isInteger(refine.maxDepth) ||
    refine.maxDepth < 0 ||
    refine.maxDepth > 4
  )
    throw new RangeError('invalid refinement options');
  const size = TERRAIN_GRID_SIZE;
  if (tile.heightsDm.length !== size * size) throw new RangeError('invalid height grid length');
  if (
    [carve.halfWidthM, carve.shoulderM, carve.blendM, carve.sinkM].some(
      (v) => !Number.isFinite(v) || v < 0,
    )
  )
    throw new RangeError('invalid carve dimensions');
  const origin = tileOrigin(tile.coord);
  const step = TERRAIN_GRID_STEP_M;
  const scale = 2 ** refine.maxDepth;
  const side = (size - 1) * scale;
  const stride = side + 1;
  // The transition must lie outside the nonlinear carve, where hanging vertices
  // still lie on the original affine triangle and cannot open a vertical crack.
  const radius = Math.max(
    refine.refineRadiusM,
    carve.halfWidthM + carve.shoulderM + carve.blendM + step * Math.SQRT2,
  );
  const carver = createTerrainCarver(origin, carve, radius);
  const positions = new Float32Array(stride * stride * 3);
  const uvs = new Float32Array(stride * stride * 2);
  const nearRoad = new Float32Array(stride * stride);
  const indices = new Uint32Array((size - 1) ** 2 * 6 * 4 ** refine.maxDepth);
  const vertices = new Int32Array(stride * stride).fill(-1);
  const proximity = new Uint8Array(stride * stride);
  let count = 0;
  let indexCount = 0;
  const raw = (col: number, row: number) => (tile.heightsDm[row * size + col] ?? 0) / 10;
  const emit = (key: number) => {
    const existing = vertices[key];
    if (existing !== undefined && existing >= 0) return existing;
    const x = key % stride;
    const y = Math.floor(key / stride);
    const col = Math.min(size - 2, Math.floor(x / scale));
    const row = Math.min(size - 2, Math.floor(y / scale));
    const u = x / scale - col;
    const v = y / scale - row;
    const sw = raw(col, row),
      se = raw(col + 1, row),
      nw = raw(col, row + 1),
      ne = raw(col + 1, row + 1);
    const height =
      sw + (se - sw) * u + (nw - sw) * v + Math.max(0, u + v - 1) * (ne - se - nw + sw);
    const px = (x * step) / scale,
      py = (y * step) / scale;
    const index = count++;
    positions.set([px, carver.height(origin.x + px, origin.y + py, height), -py], index * 3);
    uvs.set([px / TERRAIN_TILE_SIZE_M, py / TERRAIN_TILE_SIZE_M], index * 2);
    nearRoad[index] =
      1 -
      carver.distance(origin.x + px, origin.y + py, ROAD_PROXIMITY_REACH_M) /
        ROAD_PROXIMITY_REACH_M;
    vertices[key] = index;
    return index;
  };
  // Preserve base ordering, including vertices outside the refinement corridor.
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++) emit(row * scale * stride + col * scale);
  // Midpoints recur across adjacent triangles and refinement levels.
  const near = (key: number) => {
    const cached = proximity[key];
    if (cached) return cached === 2;
    const result = carver.near(
      origin.x + ((key % stride) * step) / scale,
      origin.y + (Math.floor(key / stride) * step) / scale,
      radius,
    );
    proximity[key] = result ? 2 : 1;
    return result;
  };
  const boundary = (a: number, b: number) => {
    const ax = a % stride,
      bx = b % stride,
      ay = Math.floor(a / stride),
      by = Math.floor(b / stride);
    return (ax === bx && (ax === 0 || ax === side)) || (ay === by && (ay === 0 || ay === side));
  };
  const triangle = (a: number, b: number, c: number, depth: number): void => {
    if (depth < refine.maxDepth) {
      const ab = (a + b) / 2,
        bc = (b + c) / 2,
        ca = (c + a) / 2;
      const nab = near(ab),
        nbc = near(bc),
        nca = near(ca);
      if (nab || nbc || nca) {
        // Interior red refinement leaves harmless affine T-junctions in the outer
        // corridor. Boundary splits depend ONLY on this edge, never a tile's centroid.
        const sab = !boundary(a, b) || nab,
          sbc = !boundary(b, c) || nbc,
          sca = !boundary(c, a) || nca;
        const next = depth + 1;
        if (sab && sbc && sca) {
          triangle(a, ab, ca, next);
          triangle(ab, b, bc, next);
          triangle(ca, bc, c, next);
          triangle(ab, bc, ca, next);
        } else if (sab && sbc) {
          triangle(b, bc, ab, next);
          triangle(a, ab, c, next);
          triangle(ab, bc, c, next);
        } else if (sbc && sca) {
          triangle(c, ca, bc, next);
          triangle(b, bc, a, next);
          triangle(bc, ca, a, next);
        } else if (sca && sab) {
          triangle(a, ab, ca, next);
          triangle(c, ca, b, next);
          triangle(ca, ab, b, next);
        } else if (sab) {
          triangle(a, ab, c, next);
          triangle(ab, b, c, next);
        } else if (sbc) {
          triangle(b, bc, a, next);
          triangle(bc, c, a, next);
        } else {
          triangle(c, ca, b, next);
          triangle(ca, a, b, next);
        }
        return;
      }
    }
    indices.set([emit(a), emit(b), emit(c)], indexCount);
    indexCount += 3;
  };
  for (let row = 0; row < size - 1; row++)
    for (let col = 0; col < size - 1; col++) {
      const a = row * scale * stride + col * scale,
        b = a + scale,
        c = a + scale * stride;
      triangle(a, b, c, 0);
      triangle(b, c + scale, c, 0);
    }
  const result = positions.slice(0, count * 3);
  const sums = new Float64Array(count * 3);
  for (let i = 0; i < indexCount; i += 3) {
    const a = (indices[i] ?? 0) * 3,
      b = (indices[i + 1] ?? 0) * 3,
      c = (indices[i + 2] ?? 0) * 3;
    const ax = (result[b] ?? 0) - (result[a] ?? 0),
      ay = (result[b + 1] ?? 0) - (result[a + 1] ?? 0),
      az = (result[b + 2] ?? 0) - (result[a + 2] ?? 0);
    const bx = (result[c] ?? 0) - (result[a] ?? 0),
      by = (result[c + 1] ?? 0) - (result[a + 1] ?? 0),
      bz = (result[c + 2] ?? 0) - (result[a + 2] ?? 0);
    for (const offset of [a, b, c]) {
      sums[offset] = (sums[offset] ?? 0) + ay * bz - az * by;
      sums[offset + 1] = (sums[offset + 1] ?? 0) + az * bx - ax * bz;
      sums[offset + 2] = (sums[offset + 2] ?? 0) + ax * by - ay * bx;
    }
  }
  const normals = new Float32Array(count * 3);
  for (let i = 0; i < normals.length; i += 3) {
    const x = sums[i] ?? 0,
      y = sums[i + 1] ?? 0,
      z = sums[i + 2] ?? 0;
    const length = Math.hypot(x, y, z);
    normals.set([x / length, y / length, z / length], i);
  }
  return {
    anchor: { x: origin.x, y: 0, z: -origin.y },
    positions: result,
    indices: indices.slice(0, indexCount),
    normals,
    uvs: uvs.slice(0, count * 2),
    nearRoad: nearRoad.slice(0, count),
  };
}
