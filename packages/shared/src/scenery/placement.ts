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
    const nearest = nearestRoadPoint(x, z, road);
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

function nearestRoadPoint(x: number, z: number, road: readonly Vec2[]) {
  // An empty road has infinite clearance; a single vertex is a point road.
  let nearest = { x: 0, z: 0, distanceSquared: Infinity };
  let previous: Vec2 | undefined;
  for (const point of road) {
    const a = previous ?? point;
    const dx = point.x - a.x;
    const dz = point.y - a.y;
    const lengthSquared = dx * dx + dz * dz;
    const t =
      lengthSquared === 0
        ? 0
        : Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.y) * dz) / lengthSquared));
    const px = a.x + t * dx;
    const pz = a.y + t * dz;
    const distanceSquared = (x - px) ** 2 + (z - pz) ** 2;
    if (distanceSquared < nearest.distanceSquared) {
      nearest = { x: px, z: pz, distanceSquared };
    }
    previous = point;
  }
  return nearest;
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
