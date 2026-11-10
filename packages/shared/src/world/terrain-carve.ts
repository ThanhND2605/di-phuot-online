import { TERRAIN_TILE_SIZE_M } from '../terrain/tiles.ts';
import { routePointAt } from './route-sampling.ts';
import type { RoadCarveOptions } from './terrain-mesh.ts';
import type { RoutePointLike } from './route-sampling.ts';

// Internal shared projector: cull once, then reuse for raw-height carving and refinement.
export function createTerrainCarver(
  origin: { x: number; y: number },
  carve?: RoadCarveOptions,
  extraRadius = 0,
) {
  const core = carve === undefined ? 0 : carve.halfWidthM + carve.shoulderM;
  const radius = core + (carve?.blendM ?? 0);
  const cullRadius = Math.max(radius, extraRadius);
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
        Math.max(a.x, b.x) < origin.x - cullRadius ||
        Math.min(a.x, b.x) > origin.x + TERRAIN_TILE_SIZE_M + cullRadius ||
        Math.max(a.y, b.y) < origin.y - cullRadius ||
        Math.min(a.y, b.y) > origin.y + TERRAIN_TILE_SIZE_M + cullRadius
      )
        continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      segments.push({ a, dx, dy, dh: b.elevM - a.elevM, lengthSquared: dx * dx + dy * dy });
    }
  }
  const nearest = (x: number, y: number, limit: number) => {
    let bestSquared = limit * limit;
    let roadHeight: number | undefined;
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
    return { bestSquared, roadHeight };
  };
  return {
    near: (x: number, y: number, limit: number) => nearest(x, y, limit).roadHeight !== undefined,
    height: (x: number, y: number, height: number) => {
      const { bestSquared, roadHeight } = nearest(x, y, radius);
      if (roadHeight !== undefined && carve !== undefined) {
        const distance = Math.sqrt(bestSquared);
        const t = distance <= core ? 0 : Math.min(1, (distance - core) / carve.blendM);
        // Smoothstep has zero end slopes, avoiding a sharp ledge at the shoulder/blend.
        const weight = t * t * (3 - 2 * t);
        // Sink the terrain below the road to prevent coplanar z-fighting.
        const target = roadHeight - carve.sinkM;
        height = target + (height - target) * weight;
      }
      return height;
    },
  };
}
