import { TERRAIN_TILE_SIZE_M } from '../terrain/tiles.ts';
import { createRoadRibbonBuilder } from './road-ribbon.ts';
import { routePointAt } from './route-sampling.ts';
import type { NetworkRoadCarveOptions, TerrainCarveOptions } from './terrain-mesh.ts';
import type { RoutePointLike } from './route-sampling.ts';

// Index only within a configuration's lifetime. Legacy calls get a fresh wrapper;
// the worker keeps one network configuration until the next road message.
const roadIndices = new WeakMap<NetworkRoadCarveOptions, ReturnType<typeof indexRoads>>();
function indexRoads(carve: NetworkRoadCarveOptions, cacheEdges = true) {
  return carve.polylines.map((points) => ({
    points,
    ribbon: createRoadRibbonBuilder(points, { halfWidthM: carve.halfWidthM, liftM: 0 }),
    edges: cacheEdges
      ? points.slice(1).map((b, i) => ({ a: routePointAt(points, i), b }))
      : undefined,
  }));
}

export function createTerrainCarver(
  origin: { x: number; y: number },
  options?: TerrainCarveOptions,
  extraRadius = 0,
) {
  const carve =
    options === undefined
      ? undefined
      : 'points' in options
        ? { ...options, polylines: [options.points] }
        : options;
  let index = carve === undefined ? undefined : roadIndices.get(carve);
  if (carve !== undefined && index === undefined) {
    index = indexRoads(carve, options !== undefined && !('points' in options));
    roadIndices.set(carve, index);
  }
  const carvers = (index ?? []).map((road) =>
    createPolylineCarver(origin, carve, road, extraRadius),
  );
  const single = carvers.length === 1 ? carvers[0] : undefined;
  if (single !== undefined) {
    return {
      near: single.near,
      distance: single.distance,
      height: (x: number, y: number, raw: number) => single.height(x, y, raw) ?? raw,
    };
  }
  return {
    near: (x: number, y: number, limit: number) => carvers.some((c) => c.near(x, y, limit)),
    distance: (x: number, y: number, limit: number) =>
      carvers.reduce((nearest, c) => c.distance(x, y, nearest), limit),
    height: (x: number, y: number, raw: number) => {
      let result: number | undefined;
      for (const carver of carvers) {
        const height = carver.height(x, y, raw);
        if (height !== undefined) result = result === undefined ? height : Math.min(result, height);
      }
      return result ?? raw;
    },
  };
}

// Cull once per tile and polyline, reusing the message's edge index and ribbon cache.
function createPolylineCarver(
  origin: { x: number; y: number },
  carve: NetworkRoadCarveOptions | undefined,
  road: ReturnType<typeof indexRoads>[number],
  extraRadius: number,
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
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    planes: { x: number; y: number; h: number }[];
  }[] = [];
  if (carve !== undefined) {
    const { ribbon } = road;
    // Each edge belongs to exactly one polyline; never flatten route point arrays.
    for (let i = 1; i < road.points.length; i++) {
      const edge = road.edges?.[i - 1];
      const a = edge?.a ?? routePointAt(road.points, i - 1);
      const b = edge?.b ?? routePointAt(road.points, i);
      if (
        Math.max(a.x, b.x) < origin.x - cullRadius ||
        Math.min(a.x, b.x) > origin.x + TERRAIN_TILE_SIZE_M + cullRadius ||
        Math.max(a.y, b.y) < origin.y - cullRadius ||
        Math.min(a.y, b.y) > origin.y + TERRAIN_TILE_SIZE_M + cullRadius
      )
        continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const planes: { x: number; y: number; h: number }[] = [];
      if (b.distM > a.distM && carve.halfWidthM > 0) {
        const mesh = ribbon(a.distM, b.distM);
        for (let j = 0; j < mesh.indices.length; j += 3) {
          const u = (mesh.indices[j] ?? 0) * 3;
          const v = (mesh.indices[j + 1] ?? 0) * 3;
          const w = (mesh.indices[j + 2] ?? 0) * 3;
          const ax = mesh.positions[u] ?? 0,
            ay = -(mesh.positions[u + 2] ?? 0);
          const bx = (mesh.positions[v] ?? 0) - ax,
            by = -(mesh.positions[v + 2] ?? 0) - ay;
          const cx = (mesh.positions[w] ?? 0) - ax,
            cy = -(mesh.positions[w + 2] ?? 0) - ay;
          const bh = (mesh.positions[v + 1] ?? 0) - (mesh.positions[u + 1] ?? 0);
          const ch = (mesh.positions[w + 1] ?? 0) - (mesh.positions[u + 1] ?? 0);
          const determinant = bx * cy - by * cx;
          if (Math.abs(determinant) < 1e-12) continue;
          const x = (bh * cy - ch * by) / determinant;
          const y = (bx * ch - cx * bh) / determinant;
          planes.push({ x, y, h: (mesh.positions[u + 1] ?? 0) - x * ax - y * ay });
        }
      }
      segments.push({
        a,
        dx,
        dy,
        dh: b.elevM - a.elevM,
        lengthSquared: dx * dx + dy * dy,
        planes,
        minX: Math.min(a.x, b.x) - radius,
        maxX: Math.max(a.x, b.x) + radius,
        minY: Math.min(a.y, b.y) - radius,
        maxY: Math.max(a.y, b.y) + radius,
      });
    }
  }
  // Local buckets avoid scanning every nearby hairpin at every refined vertex.
  // Dense splines put many short segments in a 32 m cell. Finer cells
  // reduce projection work without changing the conservative segment bounds.
  const bucketSize = 8;
  const stride = TERRAIN_TILE_SIZE_M / bucketSize + 1;
  const buckets: (typeof segments)[] = Array.from({ length: stride * stride }, () => []);
  for (const segment of segments) {
    const { a, dx, dy } = segment;
    const minX = Math.max(
      0,
      Math.floor((Math.min(a.x, a.x + dx) - cullRadius - origin.x) / bucketSize),
    );
    const maxX = Math.min(
      stride - 1,
      Math.floor((Math.max(a.x, a.x + dx) + cullRadius - origin.x) / bucketSize),
    );
    const minY = Math.max(
      0,
      Math.floor((Math.min(a.y, a.y + dy) - cullRadius - origin.y) / bucketSize),
    );
    const maxY = Math.min(
      stride - 1,
      Math.floor((Math.max(a.y, a.y + dy) + cullRadius - origin.y) / bucketSize),
    );
    for (let row = minY; row <= maxY; row++)
      for (let col = minX; col <= maxX; col++) buckets[row * stride + col]?.push(segment);
  }
  const candidates = (x: number, y: number) => {
    const col = Math.floor((x - origin.x) / bucketSize),
      row = Math.floor((y - origin.y) / bucketSize);
    return col < 0 || row < 0 || col >= stride || row >= stride
      ? segments
      : (buckets[row * stride + col] ?? segments);
  };
  const nearest = (x: number, y: number, limit: number, surface = false) => {
    let bestSquared = limit * limit;
    let roadHeight: number | undefined;
    let surfaceHeight = Infinity;
    for (const segment of candidates(x, y)) {
      // Refinement needs a wider corridor than carving; reject its extra
      // segments before projection and the two ribbon-plane evaluations.
      if (x < segment.minX || x > segment.maxX || y < segment.minY || y > segment.maxY) continue;
      const { a, dx, dy, dh, lengthSquared } = segment;
      const t =
        lengthSquared === 0
          ? 0
          : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared));
      const ex = x - a.x - t * dx;
      const ey = y - a.y - t * dy;
      const squared = ex * ex + ey * ey;
      // The lower envelope of the two affine ribbon faces is conservative
      // even across their diagonal. Extend it through the shoulder so terrain
      // triangles straddling the footprint remain below the road as well.
      if (surface && squared <= radius * radius) {
        for (const plane of segment.planes) {
          surfaceHeight = Math.min(
            surfaceHeight,
            a.elevM + plane.h + plane.x * (x - a.x) + plane.y * (y - a.y),
          );
        }
      }
      if (squared < bestSquared || (roadHeight === undefined && squared === bestSquared)) {
        bestSquared = squared;
        roadHeight = a.elevM + t * dh;
      }
    }
    return { bestSquared, roadHeight, surfaceHeight };
  };
  return {
    /** Metres to this road's centre line, or `limit` when it is further away than that. */
    distance: (x: number, y: number, limit: number) =>
      limit > 0 ? Math.sqrt(nearest(x, y, limit).bestSquared) : 0,
    near: (x: number, y: number, limit: number) => {
      for (const { a, dx, dy, lengthSquared } of candidates(x, y)) {
        const t =
          lengthSquared === 0
            ? 0
            : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared));
        const ex = x - a.x - t * dx,
          ey = y - a.y - t * dy;
        if (ex * ex + ey * ey <= limit * limit) return true;
      }
      return false;
    },
    height: (x: number, y: number, height: number) => {
      const { bestSquared, roadHeight, surfaceHeight } = nearest(x, y, radius, true);
      if (roadHeight !== undefined && carve !== undefined) {
        const distance = Math.sqrt(bestSquared);
        const t = distance <= core ? 0 : Math.min(1, (distance - core) / carve.blendM);
        // Smoothstep has zero end slopes, avoiding a sharp ledge at the shoulder/blend.
        const weight = t * t * (3 - 2 * t);
        // Sink the terrain below the road to prevent coplanar z-fighting.
        const target = Math.min(roadHeight, surfaceHeight) - carve.sinkM;
        height = target + (height - target) * weight;
        return height;
      }
      return undefined;
    },
  };
}
