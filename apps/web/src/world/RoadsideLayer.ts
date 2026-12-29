import {
  ROADSIDE_CHUNK_M,
  sampleRouteAt,
  STONE_RADIUS_M,
  tileCoordAt,
  tileKey,
} from '@phuot/shared';
import type {
  KmStone,
  Obstacle,
  PlacedScene,
  PlantKind,
  Roadside,
  RoadNetwork,
  SeasonParams,
} from '@phuot/shared';
import {
  CanvasTexture,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Sphere,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { BufferGeometry, Camera } from 'three';
import { patchShader, ToonMaterial, toonUniforms } from '../look/toon';
import {
  createGrassGeometry,
  createPostGeometry,
  createRockGeometry,
  createStoneGeometry,
  createStoneLabelGeometry,
  createWildflowerGeometry,
  STONE_LABEL,
} from './roadside-models';
import { hasSurfaceSampler, surfaceSamplerOf } from './surface-sampler';

const CELL_M = 64;
const POST_REACH_M = 190;
const PLANT_REACH_M = 95;
const CHUNK_RADIUS_M = 16;
/** Longest half of a roadside scene and one chunk of plants. */
const SCENE_REACH_M = 40;
/** Built a little before it is needed and kept a little longer, so turning round costs nothing. */
const KEEP_CHUNK_M = 240;
const STONE_BUILD_M = 260;
const STONE_KEEP_M = 300;
const BUILD_BUDGET_MS = 2;
const REFRESH_MOVE_M = 1.5;
const REFRESH_TURN_RAD = 0.05;
const REFRESH_MS = 250;
/** The survey line lies this far above the ground beside the road. */
const STONE_SINK_M = 0.24;
const STONE_TURN_RAD = 0.2;
const POST_CAPACITY = 512;
export const PLANT_CAPACITY: Record<PlantKind, number> = { grass: 4096, flower: 2048, rock: 256 };
const KINDS = ['grass', 'flower', 'rock'] as const;
const WILD_PETALS = ['#EE8FB6', '#F2A9C6', '#FBE6EC', '#FFC53D'];
const FIELD_LIGHT = '#FFF6E3';
const LEAF_GREEN = new Color('#7FAE5C');

interface Spot {
  readonly segmentId: string;
  readonly index: number;
  readonly x: number;
  readonly y: number;
}
interface GroundedPlant {
  readonly x: number;
  readonly elevM: number;
  readonly z: number;
  readonly cos: number;
  readonly sin: number;
  readonly scale: number;
  readonly tint: number;
  readonly reachM: number;
}
interface Chunk {
  readonly posts: ReturnType<Roadside['posts']>;
  plants?: Record<PlantKind, GroundedPlant[]>;
}
interface Batch {
  readonly mesh: InstancedMesh;
  readonly tint: InstancedBufferAttribute;
  readonly reach: InstancedBufferAttribute;
}
export interface RoadsideFrame {
  /** Real time, also while the ride is paused: plants still arrive behind a menu. */
  dtS: number;
  windS?: number;
  camera: Camera;
  terrain: { readonly meshes: ReadonlyMap<string, Mesh> };
  season: SeasonParams;
  /** Scenery detail level: slow machines see fewer plants, and only near ones. */
  detail: number;
}

/** Each plant shrinks into the ground at its own distance, so the verge never pops. */
function createPlantMaterial(grass: { value: Color }): ToonMaterial {
  return new ToonMaterial(
    { vertexColors: true, side: DoubleSide },
    {
      patch: {
        key: 'plant',
        apply(shader) {
          shader.uniforms.uGrass = grass;
          let vertex = patchShader(
            shader.vertexShader,
            '#include <common>',
            `#include <common>
attribute float accent;
attribute vec3 iTint;
attribute float iReach;
uniform vec3 uGrass;
uniform float uTime;`,
          );
          vertex = patchShader(
            vertex,
            '#include <color_vertex>',
            `#include <color_vertex>
vec4 plantRoot = modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
if ( accent > 0.5 ) vColor = iTint;
else if ( accent > -0.5 ) vColor *= uGrass * ( 0.88 + 0.24 * fract( plantRoot.x * 0.37 + plantRoot.z * 0.53 ) );`,
          );
          shader.vertexShader = patchShader(
            vertex,
            '#include <begin_vertex>',
            `#include <begin_vertex>
transformed *= 1.0 - smoothstep( iReach * 0.78, iReach, distance( plantRoot.xz, cameraPosition.xz ) );
if ( accent > -0.5 ) {
	float bend = transformed.y * transformed.y;
	transformed.x += bend * 0.55 * sin( uTime * 1.7 + plantRoot.x * 0.31 + plantRoot.z * 0.23 );
	transformed.z += bend * 0.3 * sin( uTime * 1.3 + plantRoot.x * 0.19 );
}`,
          );
          // Leaves are lit like the ground they grow on, seen from either side.
          shader.fragmentShader = patchShader(
            shader.fragmentShader,
            '#include <normal_fragment_begin>',
            '#include <normal_fragment_begin>\nnormal = normalize( vNormal );',
          );
        },
      },
    },
  );
}

const LABEL_PX_PER_M = 480;
const LABEL_FONT = '"Baloo 2", "Nunito", sans-serif';

/** The writing of one stone: what lies ahead, what lies behind, and the road number. */
function paintLabel(canvas: HTMLCanvasElement, stone: KmStone): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const px = LABEL_PX_PER_M;
  const { bodyWidthM, bodyHeightM, bodyFromM, capWidthM, capHeightM } = STONE_LABEL;
  ctx.fillStyle = '#FFFAEF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#D8402F';
  // Starts a little early, so the cream of the neighbour never bleeds into the edge of the cap.
  ctx.fillRect((bodyWidthM * 2 - 0.02) * px, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const write = (text: string, centerM: number, baseM: number, sizeM: number, maxM: number) => {
    ctx.font = `800 ${sizeM * px}px ${LABEL_FONT}`;
    ctx.save();
    ctx.translate(centerM * px, baseM * px);
    ctx.scale(Math.min(1, (maxM * px) / Math.max(1, ctx.measureText(text).width)), 1);
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };
  ctx.fillStyle = '#2A2F55';
  for (const [i, { name, km }] of [stone.ahead, stone.behind].entries()) {
    const center = (i + 0.5) * bodyWidthM;
    const base = (heightM: number) => bodyHeightM + bodyFromM - heightM;
    write(name, center, base(0.64), 0.185, bodyWidthM - 0.12);
    write(String(km), center, base(0.345), 0.33, bodyWidthM - 0.12);
    write('km', center, base(0.205), 0.15, bodyWidthM - 0.12);
  }
  ctx.fillStyle = '#FFF6E3';
  if (stone.road)
    write(stone.road, bodyWidthM * 2 + capWidthM / 2, capHeightM * 0.72, 0.205, capWidthM - 0.04);
}

/** One kilometre stone near enough to read, with its own picture. */
class StoneFigure {
  readonly group = new Group();
  private readonly material = new ToonMaterial();
  private readonly texture: CanvasTexture | undefined;
  private gone = false;

  constructor(stone: KmStone, body: BufferGeometry, label: BufferGeometry, paint: ToonMaterial) {
    const solid = new Mesh(body, paint);
    solid.castShadow = solid.receiveShadow = true;
    const writing = new Mesh(label, this.material);
    writing.receiveShadow = true;
    this.group.add(solid, writing);
    this.group.position.set(stone.x, stone.elevM - STONE_SINK_M, -stone.y);
    // Slightly towards the road, so that riders read it while they approach.
    this.group.rotation.y = -stone.headingRad - stone.side * STONE_TURN_RAD;
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(STONE_LABEL.atlasWidthM * LABEL_PX_PER_M);
    canvas.height = Math.ceil(STONE_LABEL.atlasHeightM * LABEL_PX_PER_M);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    this.texture = texture;
    this.material.map = texture;
    const paintNow = () => {
      if (this.gone) return;
      paintLabel(canvas, stone);
      texture.needsUpdate = true;
    };
    paintNow();
    // The web font may still be loading; a failed download keeps the fallback font.
    const text = `${stone.ahead.name}${stone.behind.name}${stone.road}0123456789km`;
    document.fonts?.load(`800 80px "Baloo 2"`, text).then(paintNow, () => undefined);
  }

  dispose(): void {
    this.gone = true;
    this.texture?.dispose();
    this.material.dispose();
  }
}

/** Marker posts, kilometre stones and the plants of the verge, for the road around the camera. */
export class RoadsideLayer {
  readonly group = new Group();
  private readonly roadside: Roadside;
  private readonly spots = new Map<string, Spot[]>();
  private readonly chunks = new Map<Spot, Chunk>();
  private readonly posts: InstancedMesh;
  private readonly batches: Record<PlantKind, Batch>;
  private readonly paint = new ToonMaterial({ vertexColors: true });
  private readonly grass = { value: new Color() };
  private readonly plantMaterial = createPlantMaterial(this.grass);
  private readonly stoneBody = createStoneGeometry();
  private readonly stoneLabel = createStoneLabelGeometry();
  private readonly figures = new Map<KmStone, StoneFigure>();
  private readonly planted = new Group();
  private scenes: readonly PlacedScene[] = [];
  private petals: Color[] = [];
  private seasonId: string | undefined;
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private readonly sphere = new Sphere(new Vector3(), CHUNK_RADIUS_M + 6);
  private readonly drawnAt = new Vector3(Infinity, 0, 0);
  private readonly drawnFacing = new Quaternion();
  private drawnDetail = -1;
  private sinceRefreshMs = Infinity;
  private changed = true;
  /** Chunks in reach that still wait for ground or for time. */
  pending = 0;

  constructor(network: RoadNetwork, roadside: Roadside) {
    this.roadside = roadside;
    for (const { id, points, lengthM } of network.segments)
      for (let index = 0; index * ROADSIDE_CHUNK_M < lengthM; index++) {
        const at = Math.min(lengthM, (index + 0.5) * ROADSIDE_CHUNK_M);
        const { x, y } = sampleRouteAt(points, at);
        const key = cellKey(x, y);
        const spot = { segmentId: id, index, x, y };
        const cell = this.spots.get(key);
        if (cell) cell.push(spot);
        else this.spots.set(key, [spot]);
      }
    this.posts = new InstancedMesh(createPostGeometry(), this.paint, POST_CAPACITY);
    this.posts.castShadow = true;
    this.prepare(this.posts);
    const batch = (kind: PlantKind, geometry: BufferGeometry): Batch => {
      const capacity = PLANT_CAPACITY[kind];
      const tint = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
      const reach = new InstancedBufferAttribute(new Float32Array(capacity), 1);
      tint.setUsage(DynamicDrawUsage);
      reach.setUsage(DynamicDrawUsage);
      geometry.setAttribute('iTint', tint);
      geometry.setAttribute('iReach', reach);
      const mesh = new InstancedMesh(geometry, this.plantMaterial, capacity);
      this.prepare(mesh);
      return { mesh, tint, reach };
    };
    this.batches = {
      grass: batch('grass', createGrassGeometry()),
      flower: batch('flower', createWildflowerGeometry()),
      rock: batch('rock', createRockGeometry()),
    };
    this.group.add(this.planted);
  }

  private prepare(mesh: InstancedMesh): void {
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.receiveShadow = true;
    // Chunks are culled by hand below: one box around all of them would always be in view.
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.planted.add(mesh);
  }

  /** How many things of each kind are drawn now. */
  get counts(): Record<PlantKind | 'post' | 'stone', number> {
    return {
      grass: this.batches.grass.mesh.count,
      flower: this.batches.flower.mesh.count,
      rock: this.batches.rock.mesh.count,
      post: this.posts.count,
      stone: this.figures.size,
    };
  }

  /** Stones are solid whether they are drawn or not. */
  obstaclesNear(
    x: number,
    y: number,
    radiusM: number,
    into: readonly Obstacle[] = [],
  ): readonly Obstacle[] {
    const near = this.roadside.stones.filter(
      (stone) => Math.hypot(stone.x - x, stone.y - y) <= radiusM + STONE_RADIUS_M,
    );
    if (!near.length) return into;
    return [
      ...into,
      ...near.map((stone): Obstacle => ({
        shape: 'circle',
        kind: 'rock',
        x: stone.x,
        y: stone.y,
        radiusM: STONE_RADIUS_M - 0.05,
      })),
    ];
  }

  /** Nothing grows where people have put up a stall; the same array changes nothing. */
  leaveRoomFor(scenes: readonly PlacedScene[]): void {
    if (scenes === this.scenes) return;
    this.scenes = scenes;
    this.chunks.clear();
    this.changed = true;
  }

  update({ dtS, windS = dtS, camera, terrain, season, detail }: RoadsideFrame): void {
    toonUniforms.uTime.value += windS;
    this.setSeason(season);
    const { x } = camera.position;
    const y = -camera.position.z;
    const near = this.near(x, y);
    this.updateStones(x, y);
    this.build(near, terrain, PLANT_REACH_M * reachShare(detail) + CHUNK_RADIUS_M);

    this.sinceRefreshMs += dtS * 1000;
    const moved =
      this.drawnAt.distanceTo(camera.position) > REFRESH_MOVE_M ||
      this.drawnFacing.angleTo(camera.quaternion) > REFRESH_TURN_RAD ||
      this.drawnDetail !== detail;
    if (!moved && !(this.changed && this.sinceRefreshMs >= REFRESH_MS)) return;
    this.draw(near, camera, detail);
  }

  private setSeason(season: SeasonParams): void {
    if (this.seasonId === season.id) return;
    this.seasonId = season.id;
    this.grass.value.set(season.palette.ground).lerp(LEAF_GREEN, 0.75);
    // Wild flowers follow the fields of the season when there are any.
    this.petals = (
      season.flowerField ? [...season.flowerField.colors, FIELD_LIGHT] : WILD_PETALS
    ).map((hex) => new Color(hex));
    this.changed = true;
    this.sinceRefreshMs = Infinity;
  }

  private near(x: number, y: number): { spot: Spot; distanceM: number }[] {
    const found: { spot: Spot; distanceM: number }[] = [];
    const reach = Math.ceil(KEEP_CHUNK_M / CELL_M);
    const [cx, cy] = [Math.floor(x / CELL_M), Math.floor(y / CELL_M)];
    for (let ix = cx - reach; ix <= cx + reach; ix++)
      for (let iy = cy - reach; iy <= cy + reach; iy++)
        for (const spot of this.spots.get(`${ix}:${iy}`) ?? []) {
          const distanceM = Math.hypot(spot.x - x, spot.y - y);
          if (distanceM <= KEEP_CHUNK_M) found.push({ spot, distanceM });
        }
    return found.sort((a, b) => a.distanceM - b.distanceM);
  }

  private updateStones(x: number, y: number): void {
    for (const [stone, figure] of this.figures)
      if (Math.hypot(stone.x - x, stone.y - y) > STONE_KEEP_M) {
        this.group.remove(figure.group);
        figure.dispose();
        this.figures.delete(stone);
      }
    for (const stone of this.roadside.stones) {
      if (this.figures.has(stone) || Math.hypot(stone.x - x, stone.y - y) > STONE_BUILD_M) continue;
      const figure = new StoneFigure(stone, this.stoneBody, this.stoneLabel, this.paint);
      this.figures.set(stone, figure);
      this.group.add(figure.group);
    }
  }

  /** Nearest first and a little per frame: riding on must never wait for grass. */
  private build(
    near: readonly { spot: Spot; distanceM: number }[],
    terrain: RoadsideFrame['terrain'],
    plantReachM: number,
  ): void {
    const wanted = new Set(near.map(({ spot }) => spot));
    for (const spot of this.chunks.keys()) if (!wanted.has(spot)) this.chunks.delete(spot);
    const started = performance.now();
    this.pending = 0;
    let samplersLeft = 1;
    for (const { spot, distanceM } of near) {
      let chunk = this.chunks.get(spot);
      const plantsDue = distanceM <= plantReachM;
      if (chunk && (chunk.plants || !plantsDue)) continue;
      if (this.pending || performance.now() - started > BUILD_BUDGET_MS) {
        this.pending++;
        continue;
      }
      if (!chunk) {
        chunk = { posts: this.roadside.posts(spot.segmentId, spot.index) };
        this.chunks.set(spot, chunk);
        this.changed = true;
      }
      if (!plantsDue) continue;
      const plants = this.roadside.plants(spot.segmentId, spot.index);
      const grounds = new Map<string, (x: number, z: number) => number | undefined>();
      let waits = false;
      for (const plant of plants) {
        const key = tileKey(tileCoordAt(plant));
        if (grounds.has(key)) continue;
        const mesh = terrain.meshes.get(key);
        // Reading a tile for the first time takes milliseconds, so one per frame is enough.
        if (!mesh || (!hasSurfaceSampler(mesh) && samplersLeft-- <= 0)) {
          waits = true;
          break;
        }
        grounds.set(key, surfaceSamplerOf(mesh));
      }
      if (waits) {
        this.pending++;
        continue;
      }
      const grounded: Record<PlantKind, GroundedPlant[]> = { grass: [], flower: [], rock: [] };
      const taken = this.scenes
        .filter((scene) => Math.hypot(scene.x - spot.x, scene.y - spot.y) < SCENE_REACH_M)
        .flatMap(({ clear }) => clear);
      for (const [i, { kind, x, y, turnRad, scale, tint }] of plants.entries()) {
        if (taken.some((area) => Math.hypot(area.x - x, area.y - y) < area.radiusM)) continue;
        const elevM = grounds.get(tileKey(tileCoordAt({ x, y })))?.(x, -y);
        if (elevM === undefined) continue;
        // Many plants close by, thinning out evenly towards the last few in the distance.
        const share = (i * 0.618034) % 1;
        grounded[kind].push({
          x,
          elevM: elevM - 0.02,
          z: -y,
          cos: Math.cos(turnRad),
          sin: Math.sin(turnRad),
          scale,
          tint,
          reachM: 30 + (PLANT_REACH_M - 30) * (1 - share) ** 1.6,
        });
      }
      chunk.plants = grounded;
      this.changed = true;
    }
  }

  private draw(
    near: readonly { spot: Spot; distanceM: number }[],
    camera: Camera,
    detail: number,
  ): void {
    this.drawnAt.copy(camera.position);
    this.drawnFacing.copy(camera.quaternion);
    this.drawnDetail = detail;
    this.sinceRefreshMs = 0;
    this.changed = false;
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    // The map is wider than a GPU float is precise: draw relative to a corner close by.
    const originX = Math.floor(camera.position.x / CELL_M) * CELL_M;
    const originZ = Math.floor(camera.position.z / CELL_M) * CELL_M;
    this.planted.position.set(originX, 0, originZ);
    const counts: Record<PlantKind, number> = { grass: 0, flower: 0, rock: 0 };
    const share = reachShare(detail);
    let posts = 0;
    for (const { spot, distanceM } of near) {
      const chunk = this.chunks.get(spot);
      if (!chunk) continue;
      const elevM = chunk.posts[0]?.elevM ?? chunk.plants?.grass[0]?.elevM ?? camera.position.y;
      this.sphere.center.set(spot.x, elevM, -spot.y);
      if (!this.frustum.intersectsSphere(this.sphere)) continue;
      if (distanceM <= POST_REACH_M)
        for (const post of chunk.posts) {
          if (posts >= POST_CAPACITY) break;
          write(this.posts.instanceMatrix.array, posts++, {
            x: post.x - originX,
            y: post.elevM,
            z: -post.y - originZ,
            cos: Math.cos(-post.headingRad),
            sin: Math.sin(-post.headingRad),
            scale: 1,
          });
        }
      if (!chunk.plants) continue;
      for (const kind of KINDS) {
        const { mesh, tint, reach } = this.batches[kind];
        for (const plant of chunk.plants[kind]) {
          const reachM = plant.reachM * share;
          const awayM = Math.hypot(plant.x - camera.position.x, plant.z - camera.position.z);
          if (awayM > reachM + REFRESH_MOVE_M || counts[kind] >= PLANT_CAPACITY[kind]) continue;
          const at = counts[kind]++;
          write(mesh.instanceMatrix.array, at, {
            x: plant.x - originX,
            y: plant.elevM,
            z: plant.z - originZ,
            cos: plant.cos,
            sin: plant.sin,
            scale: plant.scale,
          });
          reach.array[at] = reachM;
          this.petals[
            Math.min(this.petals.length - 1, Math.floor(plant.tint * this.petals.length))
          ]!.toArray(tint.array, at * 3);
        }
      }
    }
    upload(this.posts, posts);
    for (const kind of KINDS) {
      const { mesh, tint, reach } = this.batches[kind];
      upload(mesh, counts[kind]);
      for (const attribute of [tint, reach]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, counts[kind] * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    for (const figure of this.figures.values()) figure.dispose();
    this.figures.clear();
    for (const mesh of [this.posts, ...KINDS.map((kind) => this.batches[kind].mesh)]) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.stoneBody.dispose();
    this.stoneLabel.dispose();
    this.paint.dispose();
    this.plantMaterial.dispose();
  }
}

const cellKey = (x: number, y: number): string =>
  `${Math.floor(x / CELL_M)}:${Math.floor(y / CELL_M)}`;
const reachShare = (detail: number): number => 0.25 + 0.75 * detail;

/** Upright instance matrix, written straight into the buffer: thousands of them per refresh. */
function write(
  array: InstancedMesh['instanceMatrix']['array'],
  index: number,
  at: { x: number; y: number; z: number; cos: number; sin: number; scale: number },
): void {
  const { scale } = at;
  const o = index * 16;
  array[o] = at.cos * scale;
  array[o + 1] = 0;
  array[o + 2] = -at.sin * scale;
  array[o + 3] = 0;
  array[o + 4] = 0;
  array[o + 5] = scale;
  array[o + 6] = 0;
  array[o + 7] = 0;
  array[o + 8] = at.sin * scale;
  array[o + 9] = 0;
  array[o + 10] = at.cos * scale;
  array[o + 11] = 0;
  array[o + 12] = at.x;
  array[o + 13] = at.y;
  array[o + 14] = at.z;
  array[o + 15] = 1;
}
function upload(mesh: InstancedMesh, count: number): void {
  mesh.count = count;
  mesh.instanceMatrix.clearUpdateRanges();
  mesh.instanceMatrix.addUpdateRange(0, count * 16);
  mesh.instanceMatrix.needsUpdate = true;
}
