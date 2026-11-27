import type { Vec2 } from '../geo/projection.ts';
import { nextRandom } from '../sim/bike.ts';
import {
  TERRAIN_GRID_SIZE,
  TERRAIN_GRID_STEP_M,
  TERRAIN_TILE_SIZE_M,
  sampleTileHeightM,
  tileOrigin,
  type TerrainTile,
} from '../terrain/tiles.ts';

export const SCENERY_CELL_M = 16;
export const ROAD_CLEAR_M = 14;
export const MAX_SPAWNS_PER_TILE = 640;
export const FOREST_PATCH_M = 128;

export type SceneryKind = 'karst' | 'terrace' | 'tree' | 'corn' | 'house';

export interface ScenerySpawn {
  kind: SceneryKind;
  x: number;
  z: number;
  y: number;
  rotY: number;
  scale: number;
}

export interface PlacementInput {
  tile: TerrainTile;
  road: readonly Vec2[];
  roads?: readonly (readonly Vec2[])[];
  seed: number;
  exclusions?: readonly { x: number; z: number; radiusM: number }[];
}

/**
 * Smooth 0–1 woodland mask in world metres. Trees crowd where it is high, so slopes read as
 * forest patches and open fields rather than evenly scattered single trees. It depends only
 * on seed and world position, so it is continuous across tile borders.
 */
export function forestDensity(seed: number, x: number, z: number): number {
  const gx = x / FOREST_PATCH_M;
  const gz = z / FOREST_PATCH_M;
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const tx = smoothstep01(gx - ix);
  const tz = smoothstep01(gz - iz);
  const corner = (cx: number, cz: number): number =>
    cellSeed(seed ^ FOREST_SALT, cx, cz, 0) / 0x100000000;
  const south = corner(ix, iz) + (corner(ix + 1, iz) - corner(ix, iz)) * tx;
  const north = corner(ix, iz + 1) + (corner(ix + 1, iz + 1) - corner(ix, iz + 1)) * tx;
  return south + (north - south) * tz;
}

const FOREST_SALT = 0x5f0e57;

function smoothstep01(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * World x/z correspond to Vec2 x/y; height sampling uses tile-local coordinates.
 * Front direction is (sin(rotY), cos(rotY)); zero faces +z, angles wrap to [0, 2π).
 * Houses face the nearest road point within ±0.2 rad.
 */
export function placeScenery(input: PlacementInput): ScenerySpawn[] {
  const { tile, road, exclusions = [] } = input;
  const origin = tileOrigin(tile.coord);
  const cellsPerSide = TERRAIN_TILE_SIZE_M / SCENERY_CELL_M;
  const spawns: ScenerySpawn[] = [];
  const nearestRoadPoint = createRoadQuery([road, ...(input.roads ?? [])]);
  for (let cellIndex = 0; cellIndex < cellsPerSide ** 2; cellIndex += 1) {
    let seed = cellSeed(input.seed, tile.coord.ix, tile.coord.iy, cellIndex);
    const random = (): number => {
      const draw = nextRandom(seed);
      seed = draw.seed;
      return draw.value;
    };
    const local = {
      x: ((cellIndex % cellsPerSide) + random()) * SCENERY_CELL_M,
      y: (Math.floor(cellIndex / cellsPerSide) + random()) * SCENERY_CELL_M,
    };
    const x = origin.x + local.x;
    const z = origin.y + local.y;
    const nearest = nearestRoadPoint(x, z);
    const d = Math.sqrt(nearest.distanceSquared);
    if (d < ROAD_CLEAR_M) continue;
    if (exclusions.some((area) => Math.hypot(x - area.x, z - area.z) < area.radiusM)) {
      continue;
    }
    const slope = tileSlope(tile, local);
    let kind: SceneryKind;
    if (d >= 15 && d <= 70 && slope < 0.3 && random() < 0.08) {
      kind = 'house';
    } else if (d <= 250 && slope < 0.35 && random() < 0.1) {
      kind = 'corn';
    } else if (d >= 30 && d <= 500 && slope >= 0.15 && slope <= 0.7 && random() < 0.09) {
      kind = 'terrace';
    } else if (d >= 25 && (slope > 0.45 || d > 200) && random() < 0.12) {
      kind = 'karst';
    } else if (slope < 0.9 && random() < treeChance(forestDensity(input.seed, x, z))) {
      kind = 'tree';
    } else {
      continue;
    }
    const angle =
      kind === 'house'
        ? Math.atan2(nearest.x - x, nearest.z - z) + (random() - 0.5) * 0.4
        : random() * 2 * Math.PI;
    spawns.push({
      kind,
      x,
      z,
      y: sampleTileHeightM(tile, local),
      rotY: ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI),
      scale: 0.7 + 0.6 * random(),
    });
    if (spawns.length === MAX_SPAWNS_PER_TILE) break;
  }
  return spawns;
}

/** 5% in open country rising to 60% inside a forest patch. */
function treeChance(forest: number): number {
  return 0.05 + 0.55 * smoothstep01(Math.max(0, Math.min(1, (forest - 0.4) / 0.2)));
}

function cellSeed(seed: number, ix: number, iy: number, cellIndex: number): number {
  let hash = seed >>> 0;
  for (const value of [ix, iy, cellIndex]) {
    hash = Math.imul(hash ^ (value >>> 0), 0x9e3779b1) >>> 0;
    hash = (hash ^ (hash >>> 16)) >>> 0;
  }
  return hash;
}

interface RoadSegment {
  index: number;
  a: Vec2;
  dx: number;
  dz: number;
  lengthSquared: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface RoadNode {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  segments?: RoadSegment[];
  left?: RoadNode;
  right?: RoadNode;
}

function createRoadQuery(roads: readonly (readonly Vec2[])[]) {
  // Build edges within each polyline: concatenating vertices invents connecting roads.
  // A global ordinal retains the legacy tie winner without changing any RNG draws.
  let ordinal = 0;
  const segments = roads.flatMap((road) =>
    road.map((point, index): RoadSegment => {
      const a = road[index - 1] ?? point;
      const dx = point.x - a.x;
      const dz = point.y - a.y;
      // Projection can round just outside the endpoint bbox. Expand only the
      // search bounds, leaving the original projection arithmetic untouched.
      const pad =
        Math.max(1, Math.abs(a.x), Math.abs(a.y), Math.abs(point.x), Math.abs(point.y)) *
        Number.EPSILON *
        8;
      return {
        index: ordinal++,
        a,
        dx,
        dz,
        lengthSquared: dx * dx + dz * dz,
        minX: Math.min(a.x, point.x) - pad,
        maxX: Math.max(a.x, point.x) + pad,
        minZ: Math.min(a.y, point.y) - pad,
        maxZ: Math.max(a.y, point.y) + pad,
      };
    }),
  );
  const build = (items: RoadSegment[]): RoadNode => {
    const node: RoadNode = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (const segment of items) {
      node.minX = Math.min(node.minX, segment.minX);
      node.maxX = Math.max(node.maxX, segment.maxX);
      node.minZ = Math.min(node.minZ, segment.minZ);
      node.maxZ = Math.max(node.maxZ, segment.maxZ);
    }
    if (items.length <= 8) node.segments = items;
    else {
      const axisX = node.maxX - node.minX >= node.maxZ - node.minZ;
      items.sort((a, b) =>
        axisX ? a.minX + a.maxX - (b.minX + b.maxX) : a.minZ + a.maxZ - (b.minZ + b.maxZ),
      );
      const middle = Math.floor(items.length / 2);
      node.left = build(items.slice(0, middle));
      node.right = build(items.slice(middle));
    }
    return node;
  };
  const root = build(segments);
  return (x: number, z: number) => {
    // The first vertex is also a degenerate segment, exactly as in the linear scan.
    let nearest = { x: 0, z: 0, distanceSquared: Infinity };
    let nearestIndex = -1;
    const lowerBound = (node: RoadNode) => {
      const dx = Math.max(node.minX - x, 0, x - node.maxX);
      const dz = Math.max(node.minZ - z, 0, z - node.maxZ);
      return dx * dx + dz * dz;
    };
    const visit = (node: RoadNode): void => {
      if (lowerBound(node) > nearest.distanceSquared) return;
      if (node.segments) {
        for (const { index, a, dx, dz, lengthSquared } of node.segments) {
          const t =
            lengthSquared === 0
              ? 0
              : Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.y) * dz) / lengthSquared));
          const px = a.x + t * dx;
          const pz = a.y + t * dz;
          const distanceSquared = (x - px) ** 2 + (z - pz) ** 2;
          // Traversal order may differ; the original strict comparison lets
          // the earliest segment win every exact tie, including shared endpoints.
          if (
            distanceSquared < nearest.distanceSquared ||
            (distanceSquared === nearest.distanceSquared && index < nearestIndex)
          ) {
            nearest = { x: px, z: pz, distanceSquared };
            nearestIndex = index;
          }
        }
      } else if (node.left && node.right) {
        const first = lowerBound(node.left) <= lowerBound(node.right) ? node.left : node.right;
        const second = first === node.left ? node.right : node.left;
        visit(first);
        visit(second);
      }
    };
    visit(root);
    return nearest;
  };
}

function tileSlope(tile: TerrainTile, local: Vec2): number {
  const gx = local.x / TERRAIN_GRID_STEP_M;
  const gy = local.y / TERRAIN_GRID_STEP_M;
  const col = Math.min(TERRAIN_GRID_SIZE - 2, Math.floor(gx));
  const row = Math.min(TERRAIN_GRID_SIZE - 2, Math.floor(gy));
  const index = row * TERRAIN_GRID_SIZE + col;
  const sw = tile.heightsDm[index];
  const se = tile.heightsDm[index + 1];
  const nw = tile.heightsDm[index + TERRAIN_GRID_SIZE];
  const ne = tile.heightsDm[index + TERRAIN_GRID_SIZE + 1];
  if (sw === undefined || se === undefined || nw === undefined || ne === undefined) {
    throw new RangeError('height grid must contain the sampled cell');
  }
  // Differentiate the same bilinear surface as sampleTileHeightM, converting dm to m.
  const dhdx = (se - sw + (ne - nw - (se - sw)) * (gy - row)) / (10 * TERRAIN_GRID_STEP_M);
  const dhdz = (nw - sw + (ne - se - (nw - sw)) * (gx - col)) / (10 * TERRAIN_GRID_STEP_M);
  return Math.hypot(dhdx, dhdz);
}
