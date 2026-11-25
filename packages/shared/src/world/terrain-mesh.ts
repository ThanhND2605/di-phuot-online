// Local (x east, y north, metres) -> world (X = x, Y = elevation up, Z = -y).
// Every mesh uses positions relative to its world anchor to preserve Float32 precision.

import { TERRAIN_GRID_SIZE, TERRAIN_GRID_STEP_M, tileOrigin } from '../terrain/tiles.ts';
import { createTerrainCarver } from './terrain-carve.ts';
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

// Reuse this immutable options object across tiles to reuse the road edge index.
export interface NetworkRoadCarveOptions extends Omit<RoadCarveOptions, 'points'> {
  polylines: readonly (readonly RoutePointLike[])[];
}

export type TerrainCarveOptions = RoadCarveOptions | NetworkRoadCarveOptions;

function valueAt(values: Int16Array | Float32Array, index: number): number {
  const value = values[index];
  if (value === undefined) throw new RangeError('missing grid component');
  return value;
}

export function buildTerrainTileMesh(tile: TerrainTile, carve?: TerrainCarveOptions): MeshData {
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
  const carver = createTerrainCarver(origin, carve);
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const index = row * size + col;
      const height = carver.height(
        origin.x + col * step,
        origin.y + row * step,
        valueAt(tile.heightsDm, index) / 10,
      );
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
