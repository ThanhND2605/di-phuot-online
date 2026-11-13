import {
  blockCoordOf,
  blockKey,
  buildRoadRibbon,
  chunkRange,
  chunksInRange,
  ROUTE_CHUNK_LENGTH_M,
  sampleRouteAt,
  tileKey,
  tilesWithinRadius,
  TERRAIN_TILE_SIZE_M,
} from '@phuot/shared';
import type { MeshData, Route, TerrainIndex, TerrainTile } from '@phuot/shared';
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshLambertMaterial } from 'three';
import { TERRAIN_CARVE } from './terrain-config';
import { TerrainCache } from './loader';

function createMesh(data: MeshData, material: MeshLambertMaterial) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(data.normals, 3));
  geometry.setIndex(new BufferAttribute(data.indices, 1));
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  // The GPU receives small local coordinates; Three computes the camera-relative transform.
  mesh.position.set(data.anchor.x, data.anchor.y, data.anchor.z);
  return mesh;
}

class MeshStream {
  readonly group = new Group();
  readonly meshes = new Map<string, Mesh<BufferGeometry, MeshLambertMaterial>>();
  readonly material: MeshLambertMaterial;
  constructor(material: MeshLambertMaterial) {
    this.material = material;
  }
  prune(wanted: Set<string>) {
    for (const [key, mesh] of this.meshes) {
      if (wanted.has(key)) continue;
      this.group.remove(mesh);
      mesh.geometry.dispose();
      this.meshes.delete(key);
    }
  }
  add(key: string, data: MeshData) {
    const mesh = createMesh(data, this.material);
    this.meshes.set(key, mesh);
    this.group.add(mesh);
  }
  dispose() {
    this.prune(new Set());
    this.material.dispose();
  }
}

export class RoadStreamer extends MeshStream {
  private route: Route;
  constructor(route: Route) {
    super(new MeshLambertMaterial({ color: '#a59b8f' }));
    this.route = route;
  }
  update(distM: number) {
    const wanted = chunksInRange(distM, 1500, this.route.lengthM);
    this.prune(new Set(wanted.map(String)));
    wanted.sort(
      (a, b) =>
        Math.abs((a + 0.5) * ROUTE_CHUNK_LENGTH_M - distM) -
        Math.abs((b + 0.5) * ROUTE_CHUNK_LENGTH_M - distM),
    );
    let budget = 2;
    for (const index of wanted) {
      if (this.meshes.has(String(index))) continue;
      if (budget-- <= 0) break;
      const range = chunkRange(index, this.route.lengthM);
      this.add(
        String(index),
        buildRoadRibbon(this.route.points, range.fromDistM, range.toDistM, {
          halfWidthM: TERRAIN_CARVE.halfWidthM,
          liftM: 0.15,
        }),
      );
    }
    // Cover 400 m behind and 800 m ahead, including the terrain lookahead footprint.
    return chunksInRange(distM + 200, 600, this.route.lengthM).every((index) =>
      this.meshes.has(String(index)),
    );
  }
}

// Hà Giang slopes are grass up to roughly 40° and bare grey limestone beyond; tinting by the
// surface normal shows that without a texture download or extra geometry.
function createTerrainMaterial() {
  const material = new MeshLambertMaterial({ color: '#b6ca92' });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vUpness;')
      .replace(
        '#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\nvUpness = objectNormal.y;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vUpness;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb = mix(vec3(0.56, 0.57, 0.54), diffuseColor.rgb, smoothstep(0.64, 0.8, vUpness));',
      );
  };
  return material;
}

export class TerrainStreamer extends MeshStream {
  readonly tiles = new Map<string, TerrainTile>();
  private cache = new TerrainCache();
  private blocks: Set<string>;
  private worker: Worker;
  private pending = new Set<string>();
  private completed = new Map<string, MeshData>();
  private workerError: unknown;
  private route: Route;
  constructor(route: Route, index: TerrainIndex) {
    super(createTerrainMaterial());
    this.route = route;
    this.blocks = new Set(index.blocks);
    // Carving/refinement runs off the render thread to keep streaming frames responsive.
    this.worker = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' });
    this.worker.postMessage({ points: route.points });
    this.worker.onmessage = (
      event: MessageEvent<{ key: string; mesh?: MeshData; error?: string }>,
    ) => {
      if (event.data.error) this.workerError = event.data.error;
      if (event.data.mesh) this.completed.set(event.data.key, event.data.mesh);
      this.pending.delete(event.data.key);
    };
    this.worker.onerror = (event) => {
      this.workerError = event.message;
    };
  }
  get error() {
    return this.cache.error || this.workerError;
  }
  update(distM: number, aheadDistM = distM + 400) {
    const point = sampleRouteAt(this.route.points, distM);
    const wanted = tilesWithinRadius(point, 1500).filter((coord) =>
      this.blocks.has(blockKey(blockCoordOf(coord))),
    );
    // Require the nearby view and 400 m along the route, while prefetching the wider window.
    const ahead = sampleRouteAt(this.route.points, aheadDistM);
    const required = new Set(
      [...tilesWithinRadius(point, 400), ...tilesWithinRadius(ahead, 400)].map(tileKey),
    );
    wanted.sort(
      (a, b) =>
        Number(required.has(tileKey(b))) - Number(required.has(tileKey(a))) ||
        Math.hypot(
          (a.ix + 0.5) * TERRAIN_TILE_SIZE_M - point.x,
          (a.iy + 0.5) * TERRAIN_TILE_SIZE_M - point.y,
        ) -
          Math.hypot(
            (b.ix + 0.5) * TERRAIN_TILE_SIZE_M - point.x,
            (b.iy + 0.5) * TERRAIN_TILE_SIZE_M - point.y,
          ),
    );
    this.prune(new Set(wanted.map(tileKey)));
    for (const key of this.tiles.keys()) if (!this.meshes.has(key)) this.tiles.delete(key);
    for (const key of this.completed.keys()) {
      if (!wanted.some((coord) => tileKey(coord) === key)) this.completed.delete(key);
    }
    let budget = 2;
    let ready = true;
    for (const coord of wanted) {
      const key = tileKey(coord);
      if (this.meshes.has(key)) continue;
      const block = blockKey(blockCoordOf(coord));
      const data = this.cache.get(block);
      if (!data) {
        this.cache.request(block);
        if (required.has(key)) ready = false;
        continue;
      }
      const tile = data.get(key);
      // Packs contain only corridor tiles; an absent record is intentionally outside coverage.
      if (!tile) continue;
      if (budget <= 0) {
        if (required.has(key)) ready = false;
        continue;
      }
      const mesh = this.completed.get(key);
      if (mesh) {
        budget--;
        this.add(key, mesh);
        this.tiles.set(key, tile);
        this.completed.delete(key);
      } else {
        if (required.has(key)) ready = false;
        if (!this.pending.has(key) && this.pending.size + this.completed.size < 2) {
          // Waiting work must not spend the frame budget: completed lower-priority
          // tiles need to drain even when the worker queue is full.
          budget--;
          this.pending.add(key);
          this.worker.postMessage({ key, tile });
        }
      }
    }
    return ready;
  }
  override dispose() {
    this.tiles.clear();
    this.worker.terminate();
    this.completed.clear();
    this.cache.dispose();
    super.dispose();
  }
}
