import {
  blockCoordOf,
  blockKey,
  MAX_SPAWNS_PER_TILE,
  placeScenery,
  TERRAIN_BLOCK_TILES,
  TERRAIN_TILE_SIZE_M,
} from '@phuot/shared';
import type { Route, SceneryKind, ScenerySpawn, TerrainTile } from '@phuot/shared';
import {
  Camera,
  Frustum,
  Sphere,
  Group,
  InstancedMesh,
  Matrix4,
  Object3D,
  Raycaster,
  Vector3,
} from 'three';
import type { TerrainStreamer } from './streamers';
import { createSceneryModel, sceneryKinds } from './scenery-models';

type Block = {
  group: Group;
  meshes: Map<SceneryKind, InstancedMesh>;
  tiles: Map<string, { kind: SceneryKind; matrix: Matrix4 }[]>;
  signature: string;
  unfinished: Map<string, ScenerySpawn[]>;
};

export class SceneryLayer {
  readonly group = new Group();
  count = 0;
  private blocks = new Map<string, Block>();
  private pending: { block: Block; key: string; spawns: ScenerySpawn[] } | undefined;
  private transform = new Object3D();
  private ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
  private frustum = new Frustum();
  private viewMatrix = new Matrix4();
  private bounds = new Sphere(new Vector3(), 20);
  private viewVersion = 0;
  private nextCull = 0;
  private route: Pick<Route, 'points'>;
  private seed: number;
  constructor(route: Pick<Route, 'points'>, seed: number) {
    this.route = route;
    this.seed = seed;
  }

  update(terrain: Pick<TerrainStreamer, 'tiles' | 'meshes'>, camera: Camera) {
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
      if (active.has(id)) continue;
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
          const x = tile.coord.ix * TERRAIN_TILE_SIZE_M;
          const y = tile.coord.iy * TERRAIN_TILE_SIZE_M;
          // Keep original contiguous segments, including endpoints outside the window.
          // Taking the whole span avoids invented shortcuts across hairpin bends.
          let first = -1;
          let last = -1;
          const points = this.route.points;
          for (let i = 1; i < points.length; i++) {
            const a = points[i - 1]!;
            const b = points[i]!;
            if (
              Math.max(a.x, b.x) < x - 600 ||
              Math.min(a.x, b.x) > x + 1112 ||
              Math.max(a.y, b.y) < y - 600 ||
              Math.min(a.y, b.y) > y + 1112
            )
              continue;
            if (first < 0) first = i - 1;
            last = i;
          }
          const road = first < 0 ? [] : points.slice(first, last + 1);
          block.tiles.set(key, []);
          const spawns = placeScenery({ tile, road, seed: this.seed });
          block.unfinished.set(key, spawns);
          this.pending = { block, key, spawns };
          break outer;
        }
      }
    }
    const job = this.pending;
    if (job) {
      const mesh = terrain.meshes.get(job.key);
      if (mesh) {
        mesh.updateMatrixWorld(true);
        const until = performance.now() + 2;
        do {
          const spawn = job.spawns.pop();
          if (!spawn) break;
          this.ray.ray.origin.set(spawn.x, 20000, -spawn.z);
          const hit = this.ray.intersectObject(mesh, false)[0];
          if (!hit) continue;
          const origin = job.block.group.position;
          this.transform.position.set(spawn.x - origin.x, hit.point.y, -spawn.z - origin.z);
          // Placement uses north-positive coordinates, while the renderer uses south-positive Z.
          this.transform.rotation.set(0, Math.PI - spawn.rotY, 0);
          this.transform.scale.setScalar(spawn.scale);
          if (spawn.kind === 'terrace' && hit.face) {
            const normal = hit.face.normal;
            const slope = Math.hypot(normal.x, normal.z) / Math.max(0.01, normal.y);
            this.transform.rotation.y = Math.atan2(-normal.x, -normal.z);
            this.transform.scale.y *= Math.max(0.3, Math.min(2, (slope * 2.3) / 0.9));
          }
          this.transform.updateMatrix();
          job.block.tiles
            .get(job.key)!
            .push({ kind: spawn.kind, matrix: this.transform.matrix.clone() });
        } while (job.spawns.length && performance.now() < until);
        if (!job.spawns.length) {
          job.block.signature = '';
          job.block.unfinished.delete(job.key);
        }
      }
      if (!mesh || !job.spawns.length) this.pending = undefined;
    }
    this.count = 0;
    for (const [id, block] of this.blocks) {
      const tiles = active.get(id)!;
      const signature = [...tiles.keys()].join(',') + ':' + this.viewVersion;
      if (block.signature !== signature) {
        for (const mesh of block.meshes.values()) mesh.count = 0;
        for (const [key, entries] of block.tiles) {
          if (!tiles.has(key)) continue;
          for (const entry of entries) {
            this.bounds.center.setFromMatrixPosition(entry.matrix).add(block.group.position);
            if (
              !this.frustum.intersectsSphere(this.bounds) ||
              this.bounds.center.distanceToSquared(camera.position) > 1500 ** 2
            )
              continue;
            let mesh = block.meshes.get(entry.kind);
            if (!mesh) {
              const model = createSceneryModel(entry.kind);
              mesh = new InstancedMesh(
                model.geometry,
                model.material,
                MAX_SPAWNS_PER_TILE * TERRAIN_BLOCK_TILES ** 2,
              );
              mesh.count = 0;
              block.meshes.set(entry.kind, mesh);
              block.group.add(mesh);
            }
            mesh.setMatrixAt(mesh.count++, entry.matrix);
          }
        }
        for (const mesh of block.meshes.values()) {
          mesh.instanceMatrix.needsUpdate = true;
          mesh.computeBoundingSphere();
        }
        block.signature = signature;
      }
      for (const mesh of block.meshes.values()) this.count += mesh.count;
    }
  }

  private release(block: Block) {
    this.group.remove(block.group);
    for (const kind of sceneryKinds) {
      const mesh = block.meshes.get(kind);
      if (!mesh) continue;
      mesh.dispose();
      mesh.geometry.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) material.dispose();
    }
  }
  dispose() {
    for (const block of this.blocks.values()) this.release(block);
    this.blocks.clear();
    this.pending = undefined;
    this.count = 0;
  }
}
