// Local (x east, y north, metres) -> world (X = x, Y = elevation up, Z = -y).
// Every mesh uses positions relative to its world anchor to preserve Float32 precision.

import type { RoutePointLike } from './route-sampling.ts';

export interface MeshData {
  anchor: { x: number; y: number; z: number };
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

export function buildRoadRibbon(
  points: readonly RoutePointLike[],
  fromDistM: number,
  toDistM: number,
  options: { halfWidthM: number; liftM: number; maxMiterScale?: number },
): MeshData;
export function buildRoadRibbon(): MeshData {
  throw new Error('not implemented');
}
