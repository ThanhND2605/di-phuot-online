import {
  blockCoordOf,
  blockKey,
  placeScenery,
  TERRAIN_BLOCK_TILES,
  TERRAIN_TILE_SIZE_M,
} from '@phuot/shared';
import type {
  Obstacle,
  RoadNetwork,
  Route,
  SceneryKind,
  ScenerySpawn,
  TerrainTile,
  SeasonParams,
  PlacementInput,
} from '@phuot/shared';
import {
  Camera,
  Frustum,
  Sphere,
  Group,
  InstancedMesh,
  Matrix4,
  Object3D,
  Mesh,
  Vector3,
  InstancedBufferAttribute,
  BufferGeometry,
} from 'three';
import type { TerrainStreamer } from './streamers';
import { createSceneryModel, sceneryKinds, expandScenerySpawn } from './scenery-models';
import type { SceneryModel, SceneryPiece } from './scenery-models';
import { SceneryDetail, sceneryDetailKeeps } from './scenery-detail';
import { createObstacleIndex, sceneryObstacle } from './scenery-obstacles';
import type { SceneryObstacleEntry } from './scenery-obstacles';

// The shadow region spans ±70 m around the bike, with the chase camera about 8 m away.
// Keep nearby off-screen casters so turning the camera does not make road shadows pop.
const SHADOW_CASTER_KEEP_DISTANCE_M = 90;

// Terrain meshes are translated local geometry. Bucket their actual triangles once,
// so grounding thousands of cluster pieces does not raycast the full mesh each time.
export function createSurfaceSampler(mesh: Mesh) {
  const positions = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.index;
  const buckets = new Map<string, number[][]>();
  for (let i = 0; i < (index?.count ?? positions.count); i += 3) {
    const triangle: number[] = [];
    for (let j = 0; j < 3; j++) {
      const vertex = index ? index.getX(i + j) : i + j;
      triangle.push(positions.getX(vertex), positions.getY(vertex), positions.getZ(vertex));
    }
    const [ax, , az, bx, , bz, cx, , cz] = triangle as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    for (
      let x = Math.floor(Math.min(ax, bx, cx) / 16);
      x <= Math.floor(Math.max(ax, bx, cx) / 16);
      x++
    ) {
      for (
        let z = Math.floor(Math.min(az, bz, cz) / 16);
        z <= Math.floor(Math.max(az, bz, cz) / 16);
        z++
      ) {
        const key = `${x}:${z}`;
        let bucket = buckets.get(key);
        if (!bucket) buckets.set(key, (bucket = []));
        bucket.push(triangle);
      }
    }
  }
  return (worldX: number, worldZ: number): number | undefined => {
    const x = worldX - mesh.position.x,
      z = worldZ - mesh.position.z;
    for (const t of buckets.get(`${Math.floor(x / 16)}:${Math.floor(z / 16)}`) ?? []) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = t as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      const denominator = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(denominator) < 1e-12) continue;
      const a = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / denominator;
      const b = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / denominator;
      if (a >= -1e-7 && b >= -1e-7 && a + b <= 1 + 1e-7)
        return a * ay + b * by + (1 - a - b) * cy + mesh.position.y;
    }
    return undefined;
  };
}

const samplers = new WeakMap<BufferGeometry, ReturnType<typeof createSurfaceSampler>>();
/** One sampler per terrain mesh, shared by every layer that stands things on the ground. */
export function surfaceSamplerOf(mesh: Mesh): ReturnType<typeof createSurfaceSampler> {
  let sample = samplers.get(mesh.geometry);
  if (!sample) samplers.set(mesh.geometry, (sample = createSurfaceSampler(mesh)));
  return sample;
}
export const hasSurfaceSampler = (mesh: Mesh): boolean => samplers.has(mesh.geometry);

type RoadSource = { points: Route['points']; cells: Map<string, number[]> };

type Work = { spawn: ScenerySpawn; piece: SceneryPiece };
type Entry = {
  kind: SceneryKind;
  model: SceneryModel;
  matrix: Matrix4;
  heights: number[];
  blossomStyle: number;
  obstacle: Obstacle;
};
type Block = {
  group: Group;
  meshes: Map<SceneryModel, InstancedMesh>;
  tiles: Map<string, Entry[]>;
  signature: string;
  unfinished: Map<string, Work[]>;
};

export class SceneryLayer {
  readonly group = new Group();
  count = 0;
  readonly counts: Record<SceneryKind, number> = {
    karst: 0,
    terrace: 0,
    tree: 0,
    house: 0,
    corn: 0,
  };
  private obstacleIndex = createObstacleIndex();

  // Read the current detail level without rebuilding spatial cells when detail drops.
  // Ordinals belong to the tile's entries array, exactly as in the drawing loop.
  private keepsObstacle = ({ model, ordinal }: SceneryObstacleEntry): boolean =>
    sceneryDetailKeeps(model, ordinal, this.detail.level);

  obstaclesNear(x: number, y: number, radiusM: number): readonly Obstacle[] {
    return this.obstacleIndex.query(x, y, radiusM, this.keepsObstacle);
  }

  get obstacleCount(): number {
    return this.obstacleIndex.size(this.keepsObstacle);
  }

  private blocks = new Map<string, Block>();
  private pending: { block: Block; key: string; spawns: Work[] } | undefined;
  private transform = new Object3D();
  private frustum = new Frustum();
  private viewMatrix = new Matrix4();
  private bounds = new Sphere(new Vector3(), 24);
  private viewVersion = 0;
  private nextCull = 0;
  private lastUpdate = performance.now();
  readonly detail = new SceneryDetail();
  private roadSources: RoadSource[];
  private seed: number;
  private season: SeasonParams | undefined;
  private exclusions: readonly { x: number; z: number; radiusM: number }[];
  constructor(
    route: Pick<Route, 'points'> | RoadNetwork,
    seed: number,
    exclusions: readonly { x: number; z: number; radiusM: number }[] = [],
    mainSegmentId?: string,
    season?: SeasonParams,
  ) {
    // Keep the main road first so distant tiles receive the legacy placement input.
    const routes =
      'segments' in route
        ? [
            ...route.segments.filter((s) => s.id === mainSegmentId),
            ...route.segments.filter((s) => s.id !== mainSegmentId),
          ]
        : [route];
    this.roadSources = routes.map(({ points }) => ({ points, cells: new Map() }));
    // Each polyline needs its own span: one shared first/last range could join branches.
    for (const { points, cells } of this.roadSources) {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]!;
        const b = points[i]!;
        for (
          let x = Math.floor(Math.min(a.x, b.x) / TERRAIN_TILE_SIZE_M);
          x <= Math.floor(Math.max(a.x, b.x) / TERRAIN_TILE_SIZE_M);
          x++
        ) {
          for (
            let y = Math.floor(Math.min(a.y, b.y) / TERRAIN_TILE_SIZE_M);
            y <= Math.floor(Math.max(a.y, b.y) / TERRAIN_TILE_SIZE_M);
            y++
          ) {
            const key = `${x}:${y}`;
            let cell = cells.get(key);
            if (!cell) cells.set(key, (cell = []));
            cell.push(i);
          }
        }
      }
    }
    this.season = season;
    this.seed = seed;
    this.exclusions = exclusions;
  }

  setSeason(season: SeasonParams) {
    if (this.season?.id === season.id) return;
    this.dispose();
    this.season = season;
  }

  placementInput(tile: TerrainTile): PlacementInput {
    return {
      tile,
      seed: this.seed,
      exclusions: this.exclusions,
      road: this.roadForTile(tile, this.roadSources[0]!),
      roads: this.roadSources.slice(1).map((source) => this.roadForTile(tile, source)),
    };
  }

  setSeed(seed: number) {
    if (seed === this.seed) return;
    // Resume can replace the preparation seed. Release GPU resources and pending
    // placement together so normal streaming rebuilds only scenery for the new trip.
    this.dispose();
    this.seed = seed;
  }

  update(terrain: Pick<TerrainStreamer, 'tiles' | 'meshes'>, camera: Camera) {
    const frameMs = performance.now() - this.lastUpdate;
    this.lastUpdate = performance.now();
    // Judge the device only once scenery is on screen, not during the initial load.
    if (this.count > 0 && this.detail.sample(frameMs))
      for (const block of this.blocks.values()) block.signature = '';
    if (performance.now() >= this.nextCull) {
      camera.updateMatrixWorld();
      this.frustum.setFromProjectionMatrix(
        this.viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      );
      this.viewVersion++;
      this.nextCull = performance.now() + 250;
    }
    const active = new Map<string, Map<string, TerrainTile>>();
    for (const [key, tile] of terrain.tiles) {
      const id = blockKey(blockCoordOf(tile.coord));
      let tiles = active.get(id);
      if (!tiles) active.set(id, (tiles = new Map()));
      tiles.set(key, tile);
    }
    for (const [id, block] of this.blocks) {
      const activeTiles = active.get(id);
      if (activeTiles) {
        for (const key of block.tiles.keys()) {
          if (activeTiles.has(key)) continue;
          if (this.pending?.block === block && this.pending.key === key) this.pending = undefined;
          block.tiles.delete(key);
          block.unfinished.delete(key);
          this.obstacleIndex.remove(key);
          block.signature = '';
        }
        continue;
      }
      if (this.pending?.block === block) this.pending = undefined;
      this.release(block);
      this.blocks.delete(id);
    }
    // One placement tile at most per frame, then a 2 ms budget for surface grounding.
    if (!this.pending) {
      outer: for (const [id, tiles] of active) {
        let block = this.blocks.get(id);
        if (!block) {
          block = {
            group: new Group(),
            meshes: new Map(),
            tiles: new Map(),
            signature: '',
            unfinished: new Map(),
          };
          this.blocks.set(id, block);
          this.group.add(block.group);
          const first = tiles.values().next().value;
          if (!first) continue;
          const coord = blockCoordOf(first.coord);
          const size = TERRAIN_BLOCK_TILES * TERRAIN_TILE_SIZE_M;
          block.group.position.set(coord.ix * size, 0, -coord.iy * size);
        }
        for (const [key, tile] of tiles) {
          if (block.tiles.has(key)) {
            const spawns = block.unfinished.get(key);
            if (!spawns) continue;
            this.pending = { block, key, spawns };
            break outer;
          }
          const road = this.roadForTile(tile, this.roadSources[0]!);
          const roads = this.roadSources
            .slice(1)
            .map((source) => this.roadForTile(tile, source))
            .filter((points) => points.length > 0);
          block.tiles.set(key, []);
          const spawns = placeScenery({
            tile,
            road,
            // Omit roads entirely away from branches to preserve the old input byte for byte.
            ...(roads.length ? { roads } : {}),
            seed: this.seed,
            exclusions: this.exclusions,
          }).flatMap((spawn) => expandScenerySpawn(spawn).map((piece) => ({ spawn, piece })));
          block.unfinished.set(key, spawns);
          this.pending = { block, key, spawns };
          break outer;
        }
      }
    }
    const job = this.pending;
    if (job) {
      const mesh = terrain.meshes.get(job.key);
      const tile = terrain.tiles.get(job.key);
      if (mesh && tile) {
        mesh.updateMatrixWorld(true);
        const minX = tile.coord.ix * TERRAIN_TILE_SIZE_M;
        const minZ = tile.coord.iy * TERRAIN_TILE_SIZE_M;
        const maxX = minX + TERRAIN_TILE_SIZE_M;
        const maxZ = minZ + TERRAIN_TILE_SIZE_M;
        const sample = surfaceSamplerOf(mesh);
        // Only the owning mesh is stable across load orders; neighbours may never load.
        // Clamp footprint samples in placement's x/y coordinates before converting y to -z.
        const surface = (x: number, z: number) =>
          sample(Math.max(minX, Math.min(maxX, x)), -Math.max(minZ, Math.min(maxZ, z)));
        // 2 ms keeps 60 fps smooth; a slow device already drops frames, so it gets a larger
        // share (up to 8 ms) rather than waiting minutes for scenery to appear.
        const until = performance.now() + Math.min(8, Math.max(2, frameMs * 0.15));
        do {
          const work = job.spawns.pop();
          if (!work) break;
          const { spawn, piece } = work;
          if (piece.x < minX || piece.x > maxX || piece.z < minZ || piece.z > maxZ) continue;
          const hit = surface(piece.x, piece.z);
          if (hit === undefined) continue;
          // A centre sample alone leaves the downhill side hanging on steep slopes.
          let ground = hit;
          if (spawn.kind === 'karst') {
            for (let i = 0; i < 8; i++) {
              const angle = (i * Math.PI) / 4;
              const edge = surface(
                piece.x + Math.cos(angle) * piece.sx * 1.4,
                piece.z + Math.sin(angle) * piece.sz * 1.4,
              );
              if (edge !== undefined) ground = Math.min(ground, edge);
            }
          }
          const origin = job.block.group.position;
          this.transform.position.set(piece.x - origin.x, ground, -piece.z - origin.z);
          this.transform.rotation.set(0, piece.rotation, 0);
          this.transform.scale.set(piece.sx, piece.sy, piece.sz);
          const heights: number[] = [];
          if (spawn.kind === 'terrace') {
            const east = surface(piece.x + 2, piece.z);
            const west = surface(piece.x - 2, piece.z);
            const north = surface(piece.x, piece.z + 2);
            const south = surface(piece.x, piece.z - 2);
            if (
              east === undefined ||
              west === undefined ||
              north === undefined ||
              south === undefined
            )
              continue;
            const dx = (east - west) / 4,
              dz = (south - north) / 4;
            const slope = Math.max(0.05, Math.hypot(dx, dz));
            // Fields follow level contours, not placement's random decorative rotation.
            // Local +Z is downhill; the field samples determine each tread elevation.
            const angle = Math.atan2(-dx, -dz);
            this.transform.rotation.y = angle;
            this.transform.scale.set(1, 1, 1);
            // Sample the whole field, not just its centre tangent plane. The shader
            // solves contours through these elevations while keeping each tread level.
            for (const z of [-16, 0, 16])
              for (const x of [-16, 0, 16]) {
                const wx = Math.cos(angle) * x + Math.sin(angle) * z;
                const wz = -Math.sin(angle) * x + Math.cos(angle) * z;
                heights.push((surface(piece.x + wx, piece.z - wz) ?? hit - slope * z) - hit);
              }
          }
          this.transform.updateMatrix();
          job.block.tiles.get(job.key)!.push({
            kind: spawn.kind,
            model: piece.model,
            matrix: this.transform.matrix.clone(),
            heights,
            // Hash CPU dùng seed phiên và tâm cụm: cả nhóm nhận đúng cùng màu hoa.
            blossomStyle:
              ((Math.imul(Math.round(spawn.x * 100), 73856093) ^
                Math.imul(Math.round(spawn.z * 100), 19349663) ^
                this.seed) >>>
                0) %
              10,
            // Build only accepted pieces, within the existing grounding budget, using
            // final transforms (terraces override both rotation and scale above).
            obstacle: sceneryObstacle(
              piece.model,
              piece.x,
              piece.z,
              this.transform.rotation.y,
              this.transform.scale.x,
              this.transform.scale.z,
            ),
          });
        } while (job.spawns.length && performance.now() < until);
        if (!job.spawns.length) {
          this.obstacleIndex.add(
            job.key,
            job.block.tiles.get(job.key)!.map((entry, ordinal) => ({
              obstacle: entry.obstacle,
              model: entry.model,
              ordinal,
            })),
          );
          job.block.signature = '';
          job.block.unfinished.delete(job.key);
        }
      }
      if (!mesh || !job.spawns.length) this.pending = undefined;
    }
    this.count = 0;
    for (const kind of sceneryKinds) this.counts[kind] = 0;
    for (const [id, block] of this.blocks) {
      const tiles = active.get(id)!;
      const signature = [...tiles.keys()].join(',') + ':' + this.viewVersion;
      if (block.signature !== signature) {
        // Size each instanced mesh from what the block really holds: a fixed worst-case
        // capacity would reserve tens of MB per block now that tiles carry ~400 spawns.
        const need = new Map<SceneryModel, number>();
        for (const entries of block.tiles.values())
          for (const entry of entries) need.set(entry.model, (need.get(entry.model) ?? 0) + 1);
        for (const [kind, count] of need) {
          const current = block.meshes.get(kind);
          if (current && current.instanceMatrix.count >= count) continue;
          if (current) this.discard(block, current);
          const model = createSceneryModel(kind, this.season);
          // Headroom so tiles finishing one by one do not rebuild the mesh every time.
          const mesh = new InstancedMesh(model.geometry, model.material, Math.ceil(count * 1.5));
          if (kind === 'terrace')
            for (let row = 0; row < 3; row++)
              mesh.geometry.setAttribute(
                `terrain${row}`,
                new InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3), 3),
              );
          if (kind === 'tree' || kind === 'shrub')
            mesh.geometry.setAttribute(
              'blossomStyle',
              new InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count), 1),
            );
          mesh.frustumCulled = true;
          mesh.castShadow = kind !== 'terrace' && kind !== 'corn';
          mesh.receiveShadow = kind === 'terrace' || kind === 'corn';
          block.meshes.set(kind, mesh);
          block.group.add(mesh);
        }
        for (const mesh of block.meshes.values()) mesh.count = 0;
        for (const [key, entries] of block.tiles) {
          if (!tiles.has(key)) continue;
          for (const [ordinal, entry] of entries.entries()) {
            if (!sceneryDetailKeeps(entry.model, ordinal, this.detail.level)) continue;
            this.bounds.center.setFromMatrixPosition(entry.matrix).add(block.group.position);
            this.bounds.radius = entry.model === 'terrace' ? 40 : 24;
            const mesh = block.meshes.get(entry.model)!;
            const distanceSquared = this.bounds.center.distanceToSquared(camera.position);
            if (
              (!this.frustum.intersectsSphere(this.bounds) &&
                !(mesh.castShadow && distanceSquared <= SHADOW_CASTER_KEEP_DISTANCE_M ** 2)) ||
              distanceSquared > 1200 ** 2
            )
              continue;
            if (entry.model === 'terrace')
              for (let row = 0; row < 3; row++)
                mesh.geometry
                  .getAttribute(`terrain${row}`)
                  .setXYZ(
                    mesh.count,
                    entry.heights[row * 3]!,
                    entry.heights[row * 3 + 1]!,
                    entry.heights[row * 3 + 2]!,
                  );
            const blossom = mesh.geometry.getAttribute('blossomStyle');
            if (blossom) blossom.setX(mesh.count, entry.blossomStyle);
            mesh.setMatrixAt(mesh.count++, entry.matrix);
          }
        }
        for (const mesh of block.meshes.values()) {
          mesh.instanceMatrix.needsUpdate = true;
          const blossom = mesh.geometry.getAttribute('blossomStyle');
          if (blossom) blossom.needsUpdate = true;
          for (let row = 0; row < 3; row++) {
            const heights = mesh.geometry.getAttribute(`terrain${row}`);
            if (heights) heights.needsUpdate = true;
          }
          mesh.computeBoundingSphere();
        }
        block.signature = signature;
      }
      for (const [model, mesh] of block.meshes) {
        this.count += mesh.count;
        this.counts[model === 'spire' ? 'karst' : model === 'shrub' ? 'tree' : model] += mesh.count;
      }
    }
    const telemetry =
      typeof document === 'undefined'
        ? null
        : document.querySelector<HTMLElement>('[data-ride-speed]');
    if (telemetry) {
      telemetry.dataset.sceneryDetail = String(this.detail.level);
      telemetry.dataset.sceneryPending = String(
        [...active].reduce(
          (sum, [id, tiles]) =>
            sum +
            [...tiles.keys()].filter(
              (key) =>
                !this.blocks.get(id)?.tiles.has(key) || this.blocks.get(id)?.unfinished.has(key),
            ).length,
          0,
        ),
      );
      for (const kind of sceneryKinds)
        telemetry.dataset[`scenery${kind[0]!.toUpperCase()}${kind.slice(1)}`] = String(
          this.counts[kind],
        );
    }
  }

  private roadForTile(tile: TerrainTile, source: RoadSource) {
    const x = tile.coord.ix * TERRAIN_TILE_SIZE_M;
    const y = tile.coord.iy * TERRAIN_TILE_SIZE_M;
    let first = Infinity;
    let last = -1;
    const { points, cells } = source;
    for (
      let col = Math.floor((x - 600) / TERRAIN_TILE_SIZE_M);
      col <= Math.floor((x + 1112) / TERRAIN_TILE_SIZE_M);
      col++
    ) {
      for (
        let row = Math.floor((y - 600) / TERRAIN_TILE_SIZE_M);
        row <= Math.floor((y + 1112) / TERRAIN_TILE_SIZE_M);
        row++
      ) {
        for (const i of cells.get(`${col}:${row}`) ?? []) {
          const a = points[i - 1]!;
          const b = points[i]!;
          if (
            Math.max(a.x, b.x) < x - 600 ||
            Math.min(a.x, b.x) > x + 1112 ||
            Math.max(a.y, b.y) < y - 600 ||
            Math.min(a.y, b.y) > y + 1112
          )
            continue;
          first = Math.min(first, i - 1);
          last = Math.max(last, i);
        }
      }
    }
    return last < 0 ? [] : points.slice(first, last + 1);
  }

  private discard(block: Block, mesh: InstancedMesh) {
    block.group.remove(mesh);
    mesh.dispose();
    mesh.geometry.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) material.dispose();
  }

  private release(block: Block) {
    for (const key of block.tiles.keys()) this.obstacleIndex.remove(key);
    this.group.remove(block.group);
    for (const mesh of block.meshes.values()) this.discard(block, mesh);
    block.meshes.clear();
  }
  dispose() {
    for (const block of this.blocks.values()) this.release(block);
    this.blocks.clear();
    this.pending = undefined;
    this.count = 0;
    for (const kind of sceneryKinds) this.counts[kind] = 0;
  }
}
