// Local (x east, y north, metres) -> world (X = x, Y = elevation up, Z = -y).
// Every mesh uses positions relative to its world anchor to preserve Float32 precision.

import {
  TERRAIN_GRID_SIZE,
  TERRAIN_GRID_STEP_M,
  TERRAIN_TILE_SIZE_M,
  tileOrigin,
} from '../terrain/tiles.ts';
import { routePointAt } from './route-sampling.ts';
import type { TerrainTile } from '../terrain/tiles.ts';
import type { MeshData } from './road-ribbon.ts';
import type { RoutePointLike } from './route-sampling.ts';

export interface RoadCarveOptions {
  points: readonly RoutePointLike[];
  halfWidthM: number;
  shoulderM: number;
  blendM: number;
  sinkM: number;
}

function valueAt(values: Int16Array | Float32Array, index: number): number {
  const value = values[index];
  if (value === undefined) throw new RangeError('missing grid component');
  return value;
}

export function buildTerrainTileMesh(tile: TerrainTile, carve?: RoadCarveOptions): MeshData {
  const size = TERRAIN_GRID_SIZE;
  const step = TERRAIN_GRID_STEP_M;
  if (tile.heightsDm.length !== size * size) throw new RangeError('invalid height grid length');
  if (
    carve !== undefined &&
    [carve.halfWidthM, carve.shoulderM, carve.blendM, carve.sinkM].some(
      (v) => !Number.isFinite(v) || v < 0,
    )
  )
    throw new RangeError('invalid carve dimensions');
  const origin = tileOrigin(tile.coord);
  const anchor = { x: origin.x, y: 0, z: -origin.y };
  const positions = new Float32Array(size * size * 3);
  const normals = new Float32Array(size * size * 3);
  const uvs = new Float32Array(size * size * 2);
  const indices = new Uint32Array((size - 1) * (size - 1) * 6);
  const core = carve === undefined ? 0 : carve.halfWidthM + carve.shoulderM;
  const radius = core + (carve?.blendM ?? 0);
  const segments: {
    a: RoutePointLike;
    dx: number;
    dy: number;
    dh: number;
    lengthSquared: number;
  }[] = [];
  if (carve !== undefined) {
    // Cull once per tile, so each grid vertex only projects onto nearby route segments.
    for (let i = 1; i < carve.points.length; i += 1) {
      const a = routePointAt(carve.points, i - 1);
      const b = routePointAt(carve.points, i);
      if (
        Math.max(a.x, b.x) < origin.x - radius ||
        Math.min(a.x, b.x) > origin.x + TERRAIN_TILE_SIZE_M + radius ||
        Math.max(a.y, b.y) < origin.y - radius ||
        Math.min(a.y, b.y) > origin.y + TERRAIN_TILE_SIZE_M + radius
      )
        continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      segments.push({ a, dx, dy, dh: b.elevM - a.elevM, lengthSquared: dx * dx + dy * dy });
    }
  }
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const index = row * size + col;
      let height = valueAt(tile.heightsDm, index) / 10;
      let bestSquared = radius * radius;
      let roadHeight: number | undefined;
      const x = origin.x + col * step;
      const y = origin.y + row * step;
      for (const segment of segments) {
        const { a, dx, dy, dh, lengthSquared } = segment;
        const t =
          lengthSquared === 0
            ? 0
            : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared));
        const ex = x - a.x - t * dx;
        const ey = y - a.y - t * dy;
        const squared = ex * ex + ey * ey;
        if (squared < bestSquared || (roadHeight === undefined && squared === bestSquared)) {
          bestSquared = squared;
          roadHeight = a.elevM + t * dh;
        }
      }
      if (roadHeight !== undefined && carve !== undefined) {
        const distance = Math.sqrt(bestSquared);
        const t = distance <= core ? 0 : Math.min(1, (distance - core) / carve.blendM);
        // Smoothstep has zero end slopes, avoiding a sharp ledge at the shoulder/blend.
        const weight = t * t * (3 - 2 * t);
        // Sink the terrain below the road to prevent coplanar z-fighting.
        const target = roadHeight - carve.sinkM;
        height = target + (height - target) * weight;
      }
      positions[index * 3] = col * step;
      positions[index * 3 + 1] = height;
      positions[index * 3 + 2] = -row * step;
      uvs[index * 2] = col / (size - 1);
      uvs[index * 2 + 1] = row / (size - 1);
      if (col < size - 1 && row < size - 1) {
        indices.set(
          [index, index + 1, index + size, index + 1, index + size + 1, index + size],
          (row * (size - 1) + col) * 6,
        );
      }
    }
  }
  // Differentiate the carved surface; boundary samples use one-sided differences
  // because this API owns only one tile's height data.
  const heightAt = (col: number, row: number) => valueAt(positions, (row * size + col) * 3 + 1);
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const west = Math.max(0, col - 1);
      const east = Math.min(size - 1, col + 1);
      const south = Math.max(0, row - 1);
      const north = Math.min(size - 1, row + 1);
      const dx = (heightAt(east, row) - heightAt(west, row)) / ((east - west) * step);
      const dn = (heightAt(col, north) - heightAt(col, south)) / ((north - south) * step);
      const length = Math.hypot(dx, 1, dn);
      normals.set([-dx / length, 1 / length, dn / length], (row * size + col) * 3);
    }
  }
  return { anchor, positions, normals, uvs, indices };
}
