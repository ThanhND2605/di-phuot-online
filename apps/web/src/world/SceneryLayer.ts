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
  PlacedScene,
} from '@phuot/shared';
import {
  Camera,
  Frustum,
  Sphere,
  Group,
  InstancedMesh,
  Matrix4,
  Object3D,
  Vector3,
  InstancedBufferAttribute,
} from 'three';
import type { PacedFrame } from './render-pace';
import type { TerrainStreamer } from './streamers';
import {
  createSceneryModel,
  expandScenerySpawn,
  FAR_SCENERY,
  sceneryKinds,
} from './scenery-models';
import type { SceneryModel, SceneryPiece } from './scenery-models';
import { SceneryDetail, sceneryDetailKeeps } from './scenery-detail';
import { createObstacleIndex, sceneryObstacle } from './scenery-obstacles';
import { surfaceSamplerOf } from './surface-sampler';
import type { SceneryObstacleEntry } from './scenery-obstacles';

export { createSurfaceSampler, surfaceSamplerOf } from './surface-sampler';

// The shadow region spans ±70 m around the bike, with the chase camera about 8 m away.
// Keep nearby off-screen casters so turning the camera does not make road shadows pop.
const SHADOW_CASTER_KEEP_DISTANCE_M = 90;
// With the light at its lowest, a tall tree this far away can still reach into that region.
const SHADOW_REACH_M = 220;
/** From here on a tree is under thirty pixels high. */
const FAR_M = 280;
/** Furthest a piece reaches from its middle at scale 1, crown and eaves included. */
const REACH_M: Record<SceneryModel, number> = {
  karst: 1,
  spire: 1.2,
  terrace: 14,
  corn: 4.5,
  house: 5.3,
  tree: 3.3,
  shrub: 1.2,
};
/** Furthest somebody or something stands from the middle of a roadside scene. */
const SCENE_REACH_M = 20;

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
type BatchKey = SceneryModel | `far-${SceneryModel}`;
type Block = {
  group: Group;
  meshes: Map<BatchKey, InstancedMesh>;
  tiles: Map<string, Entry[]>;
  /** What the drawn pieces were chosen from; empty when that changed. */
  signature: string;
  viewVersion: number;
  /** Pieces at the front of each batch that can cast a shadow into view. */
  casting: Map<InstancedMesh, number>;
  unfinished: Map<string, Work[]>;
};

export interface SceneryPace extends PacedFrame {
  /** Something else can still make these frames faster, so the scenery stays whole. */
  spareScenery: boolean;
  /** Nothing will make this device fast. */
  hopeless: boolean;
}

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
  private viewServed = true;
  private readonly far: { entry: Entry; mesh: InstancedMesh }[] = [];
  private nextCull = 0;
  private lastUpdate = performance.now();
  readonly detail = new SceneryDetail();
  private roadSources: RoadSource[];
  private seed: number;
  private scenes: readonly PlacedScene[] = [];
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

  /** No tree or field reaches into the stalls beside the road; the same array changes nothing. */
  leaveRoomFor(scenes: readonly PlacedScene[]): void {
    if (scenes === this.scenes) return;
    this.dispose();
    this.scenes = scenes;
  }

  private isTaken({ model, x, z, sx, sz }: SceneryPiece): boolean {
    const reachM = REACH_M[model] * Math.max(sx, sz);
    return this.scenes.some(
      (scene) =>
        Math.hypot(scene.x - x, scene.y - z) < SCENE_REACH_M + reachM &&
        scene.clear.some((area) => Math.hypot(area.x - x, area.y - z) < area.radiusM + reachM),
    );
  }

  setSeed(seed: number) {
    if (seed === this.seed) return;
    // Resume can replace the preparation seed. Release GPU resources and pending
    // placement together so normal streaming rebuilds only scenery for the new trip.
    this.dispose();
    this.seed = seed;
  }

  update(terrain: Pick<TerrainStreamer, 'tiles' | 'meshes'>, camera: Camera, pace?: SceneryPace) {
    const frameMs = performance.now() - this.lastUpdate;
    this.lastUpdate = performance.now();
    // Judge the device only once scenery is on screen, not during the initial load.
    // The waits of a paused game are not work: they used to strip the trees behind every menu.
    const costMs = pace ? pace.frameMs - pace.waitedMs : frameMs;
    const judged = !pace || (pace.drew && !pace.spareScenery);
    // Trees that vanish in front of the rider look worse than trees that were never there, so a
    // hopeless device loses them all at once, most often while the trip is still being prepared.
    const thinner =
      this.count > 0 &&
      (pace?.hopeless ? this.detail.strip() : judged && this.detail.sample(costMs));
    if (thinner) for (const block of this.blocks.values()) block.signature = '';
    // A view is left behind only once every block has been sorted for it.
    if (performance.now() >= this.nextCull && this.viewServed) {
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
            viewVersion: 0,
            casting: new Map(),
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
          }).flatMap((spawn) =>
            expandScenerySpawn(spawn)
              .filter((piece) => !this.isTaken(piece))
              .map((piece) => ({ spawn, piece })),
          );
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
    // A new view re-sorts thousands of pieces. New tiles cannot wait for that, but blocks that are
    // only seen from another side take turns: all at once was a hitch four times a second.
    const sortUntil = performance.now() + Math.min(8, Math.max(2, frameMs * 0.1));
    let sorted = false;
    this.viewServed = true;
    for (const [id, block] of this.blocks) {
      const tiles = active.get(id)!;
      const signature = [...tiles.keys()].join(',');
      const turned = block.viewVersion !== this.viewVersion;
      if (block.signature !== signature || (turned && (!sorted || performance.now() < sortUntil))) {
        sorted = true;
        // Size each instanced mesh from what the block really holds: a fixed worst-case
        // capacity would reserve tens of MB per block now that tiles carry ~400 spawns.
        const need = new Map<SceneryModel, number>();
        for (const entries of block.tiles.values())
          for (const entry of entries) need.set(entry.model, (need.get(entry.model) ?? 0) + 1);
        for (const [kind, count] of need) this.batch(block, kind, count, false);
        for (const mesh of block.meshes.values()) mesh.count = 0;
        this.far.length = 0;
        // Without perspective a distant piece is as large as a near one.
        const shrinks = 'isPerspectiveCamera' in camera;
        for (const [key, entries] of block.tiles) {
          if (!tiles.has(key)) continue;
          for (const [ordinal, entry] of entries.entries()) {
            if (!sceneryDetailKeeps(entry.model, ordinal, this.detail.level)) continue;
            this.bounds.center.setFromMatrixPosition(entry.matrix).add(block.group.position);
            this.bounds.radius = entry.model === 'terrace' ? 40 : 24;
            const distanceSquared = this.bounds.center.distanceToSquared(camera.position);
            const far = shrinks && distanceSquared > FAR_M ** 2 && FAR_SCENERY.has(entry.model);
            const mesh = this.batch(block, entry.model, need.get(entry.model)!, far);
            if (
              (!this.frustum.intersectsSphere(this.bounds) &&
                !(mesh.castShadow && distanceSquared <= SHADOW_CASTER_KEEP_DISTANCE_M ** 2)) ||
              distanceSquared > 1200 ** 2
            )
              continue;
            if (mesh.castShadow && distanceSquared > SHADOW_REACH_M ** 2)
              this.far.push({ entry, mesh });
            else this.draw(mesh, entry);
          }
        }
        for (const mesh of block.meshes.values()) block.casting.set(mesh, mesh.count);
        for (const { entry, mesh } of this.far) this.draw(mesh, entry);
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
        block.viewVersion = this.viewVersion;
      }
      if (block.viewVersion !== this.viewVersion) this.viewServed = false;
      for (const [key, mesh] of block.meshes) {
        const model = key.replace('far-', '') as SceneryModel;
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

  /** The batch of a model in a block, made or enlarged when it cannot hold `count` pieces. */
  private batch(block: Block, kind: SceneryModel, count: number, far: boolean): InstancedMesh {
    const key: BatchKey = far ? `far-${kind}` : kind;
    const current = block.meshes.get(key);
    if (current && current.instanceMatrix.count >= count) return current;
    if (current) this.discard(block, current);
    const model = createSceneryModel(kind, this.season, far);
    // Headroom so tiles finishing one by one do not rebuild the mesh every time.
    const mesh = new InstancedMesh(model.geometry, model.material, Math.ceil(count * 1.5));
    mesh.count = 0;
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
    mesh.castShadow = !far && kind !== 'terrace' && kind !== 'corn';
    mesh.receiveShadow = !far && (kind === 'terrace' || kind === 'corn');
    // Pieces that can cast into view come first in the batch, so the shadow pass stops there.
    let drawn = 0;
    mesh.onBeforeShadow = () => {
      drawn = mesh.count;
      mesh.count = block.casting.get(mesh) ?? drawn;
    };
    mesh.onAfterShadow = () => {
      mesh.count = drawn;
    };
    block.meshes.set(key, mesh);
    block.group.add(mesh);
    return mesh;
  }

  private draw(mesh: InstancedMesh, entry: Entry) {
    const { count, geometry } = mesh;
    const { heights } = entry;
    if (entry.model === 'terrace')
      for (let row = 0; row < 3; row++)
        geometry
          .getAttribute(`terrain${row}`)
          .setXYZ(count, heights[row * 3]!, heights[row * 3 + 1]!, heights[row * 3 + 2]!);
    else geometry.getAttribute('blossomStyle')?.setX(count, entry.blossomStyle);
    mesh.setMatrixAt(count, entry.matrix);
    mesh.count = count + 1;
  }

  private discard(block: Block, mesh: InstancedMesh) {
    block.casting.delete(mesh);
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
