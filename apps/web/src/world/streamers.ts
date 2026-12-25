import {
  blockCoordOf,
  blockKey,
  NetworkRender,
  sampleRouteAt,
  tileKey,
  tilesWithinRadius,
  TERRAIN_TILE_SIZE_M,
} from '@phuot/shared';
import type {
  MeshData,
  NetworkChunk,
  RoadNetwork,
  Route,
  TerrainIndex,
  TerrainTile,
  SeasonParams,
} from '@phuot/shared';
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshLambertMaterial } from 'three';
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
  private render: NetworkRender;
  private wanted: NetworkChunk[] = [];
  private keys = new Set<string>();
  constructor(network: RoadNetwork) {
    super(new MeshLambertMaterial({ color: '#a59b8f' }));
    this.render = new NetworkRender(network, TERRAIN_CARVE.halfWidthM);
  }
  /** Drawn height of a junction, which is a flat patch and not the surveyed line. */
  junctionHeightAt(x: number, y: number): number | undefined {
    return this.render.junctionHeightAt(x, y);
  }
  update(segmentId: string, distM: number, dir: number) {
    const segment = this.render.segments.get(segmentId);
    if (!segment) return false;
    const point = sampleRouteAt(segment.points, distM);
    this.render.query(point.x, point.y, 1500, this.wanted, segmentId, distM, dir);
    this.keys.clear();
    for (const chunk of this.wanted) this.keys.add(chunk.key);
    this.prune(this.keys);
    let budget = 2;
    let ready = true;
    for (const chunk of this.wanted) {
      if (!this.meshes.has(chunk.key) && budget > 0) {
        this.add(chunk.key, this.render.build(chunk));
        budget--;
      }
      if ((chunk.priority === 0 || chunk.distance < 400) && !this.meshes.has(chunk.key))
        ready = false;
    }
    return ready;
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
  private readonly legacyRoute: Route | undefined;
  constructor(network: RoadNetwork | Route, index: TerrainIndex) {
    super(createTerrainMaterial());
    this.legacyRoute = 'segments' in network ? undefined : network;
    this.blocks = new Set(index.blocks);
    // Carving/refinement runs off the render thread to keep streaming frames responsive.
    this.worker = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' });
    this.worker.postMessage({
      polylines:
        'segments' in network
          ? network.segments.map((segment) => segment.points)
          : [network.points],
    });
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
  private seasonId: SeasonParams['id'] | undefined;
  setSeason(season: SeasonParams) {
    if (this.seasonId === season.id) return;
    this.seasonId = season.id;
    // Pha nhẹ với nền cỏ chibi gốc; phần đá dốc trong shader vẫn giữ màu trung tính.
    this.material.color.set('#b6ca92').lerp(new Color(season.palette.ground), 0.55);
  }
  get error() {
    return this.cache.error || this.workerError;
  }
  update(point: { x: number; y: number }, ahead: { x: number; y: number }): boolean;
  update(distM: number, aheadDistM?: number): boolean;
  update(center: { x: number; y: number } | number, lookahead?: { x: number; y: number } | number) {
    // Retain the single-route adapter for callers migrating to world coordinates.
    if (typeof center === 'number' && !this.legacyRoute)
      throw new Error('XY center required for network terrain');
    const point =
      typeof center === 'number' ? sampleRouteAt(this.legacyRoute!.points, center) : center;
    const ahead =
      typeof lookahead === 'object'
        ? lookahead
        : typeof center === 'number'
          ? sampleRouteAt(this.legacyRoute!.points, lookahead ?? center + 400)
          : point;
    const wanted = tilesWithinRadius(point, 1500).filter((coord) =>
      this.blocks.has(blockKey(blockCoordOf(coord))),
    );
    // Require the nearby view and 400 m along the route, while prefetching the wider window.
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
