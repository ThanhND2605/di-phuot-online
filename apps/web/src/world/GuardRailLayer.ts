import {
  createGroundSampler,
  tileCoordAt,
  sampleRouteAt,
  tileKey,
  TERRAIN_CARVE,
  type GuardRailFile,
  type RoadNetwork,
} from '@phuot/shared';
import { Group, InstancedMesh, Object3D, Color, type BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { guardRailPieces, type GuardRailPiece } from './guard-rail-pieces';
import { createSurfaceSampler } from './SceneryLayer';
import type { TerrainStreamer } from './streamers';
import { PAINT } from '../look/paint';
import { ToonMaterial } from '../look/toon';
import { VILLAGE } from '../look/village';

const STONE_COLORS = [new Color(VILLAGE.stone), new Color('#b8b6c3')];
const POST_COLOR = new Color(PAINT.cream);
const CAP_COLOR = new Color(PAINT.red);

export class GuardRailLayer {
  readonly group = new Group();
  private readonly geometry = new RoundedBoxGeometry(1, 1, 1, 1, 0.07);
  private readonly material = new ToonMaterial();
  private readonly walls: InstancedMesh;
  private readonly posts: InstancedMesh;
  private readonly caps: InstancedMesh;
  private readonly pieces: { piece: GuardRailPiece; tile: string; roadElevM: number }[];
  private readonly transform = new Object3D();
  private readonly sampler: ReturnType<typeof createGroundSampler>;
  private loaded = new Set<string>();
  private surfaces = new WeakMap<BufferGeometry, ReturnType<typeof createSurfaceSampler>>();

  constructor(network: RoadNetwork, file: GuardRailFile, terrain: TerrainStreamer) {
    this.sampler = createGroundSampler((key) => terrain.tiles.get(key), {
      polylines: network.segments.map((segment) => segment.points),
      ...TERRAIN_CARVE,
    });
    this.pieces = file.segments.flatMap((entry) => {
      const segment = network.segments.find((segment) => segment.id === entry.id);
      if (!segment) return [];
      return guardRailPieces(segment.points, entry.spans, file.roadHalfWidthM, () => 0).map(
        (piece) => ({
          piece,
          tile: tileKey(tileCoordAt(piece)),
          roadElevM: sampleRouteAt(segment.points, piece.distM).elevM,
        }),
      );
    });
    const wallCount = this.pieces.filter(({ piece }) => piece.kind === 'wall').length;
    const postCount = this.pieces.length - wallCount;
    this.walls = new InstancedMesh(this.geometry, this.material, wallCount);
    this.posts = new InstancedMesh(this.geometry, this.material, postCount);
    this.caps = new InstancedMesh(this.geometry, this.material, postCount);
    const anchor = network.segments[0]!.points[0]!;
    this.group.position.set(anchor.x, 0, -anchor.y);
    for (const mesh of [this.walls, this.posts, this.caps]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
  }

  get visible(): number {
    return this.walls.count;
  }

  near(x: number, y: number): number {
    return this.pieces.filter(
      ({ piece, tile }) =>
        piece.kind === 'wall' &&
        this.loaded.has(tile) &&
        (piece.x - x) ** 2 + (piece.y - y) ** 2 <= 30 ** 2,
    ).length;
  }

  update(terrain: Pick<TerrainStreamer, 'meshes'>): void {
    if (
      this.loaded.size === terrain.meshes.size &&
      [...this.loaded].every((key) => terrain.meshes.has(key))
    )
      return;
    this.loaded = new Set(terrain.meshes.keys());
    this.walls.count = this.posts.count = this.caps.count = 0;
    const put = (
      mesh: InstancedMesh,
      p: GuardRailPiece,
      base: number,
      height: number,
      color: Color,
    ) => {
      this.transform.position.set(
        p.x - this.group.position.x,
        base + height / 2,
        -p.y - this.group.position.z,
      );
      this.transform.rotation.set(0, -p.headingRad, 0);
      this.transform.scale.set(p.widthM, height, p.lengthM);
      this.transform.updateMatrix();
      mesh.setMatrixAt(mesh.count, this.transform.matrix);
      mesh.setColorAt(mesh.count++, color);
    };
    for (const { piece: p, tile, roadElevM } of this.pieces) {
      if (!this.loaded.has(tile)) continue;
      // Sampling waits for the carved terrain tile; absent tiles never create floating barriers.
      const mesh = terrain.meshes.get(tile)!;
      let surface = this.surfaces.get(mesh.geometry);
      if (!surface) {
        surface = createSurfaceSampler(mesh);
        this.surfaces.set(mesh.geometry, surface);
      }
      // The rendered triangles interpolate the carved grid; use that surface to avoid
      // floating or buried stones where the analytic carver crosses a hairpin.
      const base = surface(p.x, -p.y) ?? this.sampler.groundElevM(p.x, p.y, 0);
      // At cliffs the carved terrain can sit metres below the road deck. Extend
      // the footing to the terrain so the low parapet remains at shoulder height.
      const shoulder = Math.max(base, roadElevM - TERRAIN_CARVE.sinkM);
      if (p.kind === 'wall') {
        put(
          this.walls,
          p,
          base,
          shoulder - base + p.heightM,
          STONE_COLORS[Math.floor(p.distM) % 3 === 0 ? 0 : 1]!,
        );
      } else {
        put(this.posts, p, shoulder + 0.6, 0.68, POST_COLOR);
        put(this.caps, p, shoulder + 0.6 + 0.68, 0.22, CAP_COLOR);
      }
    }
    for (const mesh of [this.walls, this.posts, this.caps]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const mesh of [this.walls, this.posts, this.caps]) mesh.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.loaded.clear();
    this.group.clear();
  }
}
