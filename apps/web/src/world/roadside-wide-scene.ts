import { GROUND_SIZE, onGround, SCENE_ROAD_GAP_M, SCENE_THINGS } from '@phuot/shared';
import type { GroundKind, PlacedScene, ScenePerson, SceneThing, SeasonId } from '@phuot/shared';
import {
  BufferAttribute,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Sphere,
  Vector3,
} from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Sculpt } from '../look/shapes';
import type { ToonMaterial } from '../look/toon';
import { VILLAGE } from '../look/village';
import { buffalo } from './crowd-animals';
import { LifeBatch, restPose } from './life-rig';
import type { LifeMaterials } from './life-rig';
import type { RoadsideSceneFrame } from './RoadsideSceneLayer';
import { SceneCrowd } from './roadside-scene-crowd';
import type { CrowdFrame } from './roadside-scene-crowd';
import { groundAt, groundReady, HeightGrid } from './roadside-scene-ground';
import type { SceneTerrain } from './roadside-scene-ground';
import { createSmokeMaterial, SMOKE_HEIGHT_M } from './roadside-scene-material';
import { sceneThingGeometry } from './roadside-scene-models';
import { box } from './roadside-scene-parts';
import {
  createFieldGround,
  createFlowerClump,
  createMarketGround,
  createMeadowGround,
  createRiceEars,
  createSheaf,
  createStubble,
  laidM,
  meadowFloorM,
  meadowPlants,
  ricePlants,
  sheafPlants,
  stubblePlants,
  terraceHeight,
} from './roadside-wide-ground';
import type { Plant } from './roadside-wide-ground';
import { RiceTerraces } from './roadside-rice-terraces';

/** Fifty metres of stalls are seen before three of them would be. */
export const WIDE_SHOW_M = 720;
export const WIDE_PREPARE_M = 900;
export const WIDE_DROP_M = 1080;
/** The simple figures are still people here; further out they are dust. */
const PEOPLE_M = 420;
/** Riders pull over anywhere along such a scene. */
const GUEST_M = 45;
const GUEST_MPS = 1.5;
/** Those next to the road look up, the others go on with their work; children all come running. */
const WAVE_M: Readonly<Record<GroundKind, number>> = { market: 17, field: 16, meadow: 110 };
/** Per metre of height the wind drives the smoke this far away from the road and along it. */
const SMOKE_LEAN = { x: 0.2, z: 0.32 };
/** A stall on uneven ground stands on a low wall as soon as one corner would hang this high. */
const PLINTH_FROM_M = 0.3;

export interface WideShared {
  readonly life: LifeMaterials;
  readonly unseen: LifeMaterials;
  readonly things: ToonMaterial;
  readonly fields: ToonMaterial;
  readonly plants: ToonMaterial;
  readonly smoke: BufferGeometry;
}

interface Plants {
  mesh: InstancedMesh;
  count: number;
  /** Beyond this the ground alone has the right colour. */
  untilM: number;
}
interface Plinth {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
  topM: number;
}

/** A market, a field or a meadow: built step by step, drawn in a few calls, freed as a whole. */
export class WideSceneModel {
  readonly group = new Group();
  ready = false;
  private readonly placed: PlacedScene;
  private readonly ground: NonNullable<PlacedScene['ground']>;
  private readonly shared: WideShared;
  private readonly seasonId: SeasonId;
  private readonly crowd = new SceneCrowd();
  private readonly plants: Plants[] = [];
  private readonly steps: Generator<undefined, void>;
  private readonly owned: { dispose(): void }[] = [];
  /** Everything but the smoke: turned so that -Z looks at the road. */
  private readonly inner = new Group();
  private readonly bounds: Sphere;
  private buffalo: { batch: LifeBatch; at: Matrix4 } | undefined;
  /** Who and what is there; on a hillside everything moves to the nearest tread with room for it. */
  private people: readonly ScenePerson[];
  private things: readonly SceneThing[];
  private terrain: SceneTerrain;
  private readonly frame: CrowdFrame = {
    dtS: 0,
    rider: { x: 0, z: 0, headingX: 0, headingZ: 1 },
    guest: false,
    waveM: 0,
    detail: 1,
    shadows: true,
  };

  constructor(placed: PlacedScene, shared: WideShared, terrain: SceneTerrain, seasonId: SeasonId) {
    if (!placed.ground) throw new Error(`No open ground at ${placed.spot.id}`);
    this.placed = placed;
    this.ground = placed.ground;
    this.shared = shared;
    this.terrain = terrain;
    this.seasonId = seasonId;
    this.people = placed.people.map(({ person }) => person);
    this.things = placed.things.map(({ thing }) => thing);
    const { x, y, roadM, headingRad, kind } = placed.ground;
    const { alongM, deepM } = GROUND_SIZE[kind];
    this.bounds = new Sphere(new Vector3(0, 0, deepM / 2), Math.hypot(alongM, deepM) / 2 + 3);
    this.group.visible = false;
    this.group.position.set(x, roadM, -y);
    this.inner.rotation.y = -headingRad;
    this.inner.add(this.crowd.group);
    this.group.add(this.inner);
    this.steps = this.build();
  }

  /** The next small piece of work, a few milliseconds at most. */
  step(terrain: SceneTerrain): void {
    this.terrain = terrain;
    if (!this.ready && this.steps.next().done) this.ready = true;
  }

  private *build(): Generator<undefined, void> {
    const { ground, shared, inner } = this;
    const { kind, roadM } = ground;
    const { alongM, deepM } = GROUND_SIZE[kind];
    const seed = Math.round(this.placed.spot.distM);
    // The path to a meadow starts at the road.
    const fromM = kind === 'meadow' ? 4.4 - this.outM : -2;
    const grid = new HeightGrid(alongM / 2 + 2, fromM - 1, deepM + 2);
    const world = (x: number, z: number) => onGround(ground, x, z);
    yield* groundReady(
      () => this.terrain,
      [-1, 0, 1].flatMap((side) =>
        [fromM - 1, deepM / 2, deepM + 2].map((z) => world(side * (alongM / 2 + 2), z)),
      ),
    );
    yield* grid.fill((x, z) => (groundAt(this.terrain, world(x, z)) ?? roadM) - roadM);

    let standM = (x: number, z: number) => laidM(grid, x, z);
    const terraces = kind === 'field' ? RiceTerraces.on(grid) : undefined;
    if (kind === 'market') this.lay(createMarketGround(grid), shared.fields);
    else if (terraces) {
      standM = terraces.treadM;
      this.lay(yield* terraces.ground(), shared.fields);
      yield;
      ({ things: this.things, people: this.people } = terraces.arrange(this.things, this.people));
    } else if (kind === 'field') {
      const terraceM = terraceHeight(grid);
      standM = terraceM;
      this.lay(createFieldGround(grid, terraceM), shared.fields);
    } else {
      standM = (x, z) => meadowFloorM(grid, x, z);
      this.lay(merged(createMeadowGround(grid, this.seasonId, fromM)), shared.fields);
    }
    yield;

    const plinths = this.things.flatMap((thing) => plinthOf(thing, standM));
    const floorM = (x: number, z: number): number => {
      for (const { x: px, z: pz, halfX, halfZ, topM } of plinths)
        if (Math.abs(x - px) < halfX && Math.abs(z - pz) < halfZ) return topM;
      return standM(x, z);
    };
    yield* this.crowd.build(
      this.people,
      shared,
      ({ turnDeg = 0 }) => (turnDeg * Math.PI) / 180,
      floorM,
      this.bounds,
    );

    const pieces: BufferGeometry[] = [];
    try {
      for (const [i, thing] of this.things.entries()) {
        // On a tread everything lies level; anywhere else it follows the ground.
        pieces.push(this.thing(thing, seed + i * 31, floorM, terraces !== undefined));
        yield;
      }
      for (const plinth of plinths) pieces.push(plinthGeometry(plinth));
      const mesh = new Mesh(merged(pieces.splice(0)), shared.things);
      // Kites are too high up to throw a shadow anybody could tell.
      mesh.castShadow = kind !== 'meadow';
      mesh.receiveShadow = true;
      this.owned.push(mesh.geometry);
      inner.add(mesh);
    } finally {
      for (const piece of pieces) piece.dispose();
    }
    yield;

    if (kind === 'field') {
      this.plant(createRiceEars(), terraces?.ricePlants(1050) ?? ricePlants(standM, 850), 170);
      yield;
      this.plant(createStubble(), terraces?.stubblePlants(800) ?? stubblePlants(standM, 800), 110);
      yield;
      const stooks = terraces?.sheafPlants(66, this.isFree) ?? sheafPlants(standM, this.isFree);
      const sheaves = this.plant(createSheaf(), stooks, Infinity, true);
      sheaves.castShadow = true;
      yield;
      this.addBuffalo(standM);
      yield;
    } else if (kind === 'meadow') {
      this.plant(createFlowerClump(), meadowPlants(grid, this.seasonId, 1150), 420);
      yield;
    }
    this.addSmoke(floorM);
  }

  /** From the centre line to the front edge. */
  private get outM(): number {
    const { ground, placed } = this;
    // The scene itself is anchored beside the road, where its rider stops.
    return Math.hypot(ground.x - placed.x, ground.y - placed.y) + SCENE_ROAD_GAP_M;
  }

  private lay(geometry: BufferGeometry, material: ToonMaterial): void {
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    this.owned.push(geometry);
    this.inner.add(mesh);
  }

  private thing(
    thing: SceneThing,
    seed: number,
    floorM: (x: number, z: number) => number,
    isLevel: boolean,
  ): BufferGeometry {
    const { rightM, outM, turnDeg = 0 } = thing;
    const y = floorM(rightM, outM);
    const where = new Matrix4().compose(
      new Vector3(rightM, y, outM),
      new Quaternion().setFromAxisAngle(UP, (-turnDeg * Math.PI) / 180),
      ONE,
    );
    return sceneThingGeometry(thing, seed, where, (x, z) =>
      isLevel ? 0 : floorM(rightM + x, outM + z) - y,
    );
  }

  private plant(
    geometry: BufferGeometry,
    plants: readonly Plant[],
    untilM: number,
    plain = false,
  ): InstancedMesh {
    const { shared } = this;
    const mesh = new InstancedMesh(geometry, plain ? shared.things : shared.plants, plants.length);
    const tints = new Float32Array(plants.length * 3);
    const matrix = new Matrix4();
    const at = new Vector3();
    const turn = new Quaternion();
    const scale = new Vector3();
    const tint = new Color();
    for (const [i, plant] of plants.entries()) {
      turn.setFromAxisAngle(UP, plant.turnRad);
      scale.set(plant.size, plant.size * (plant.tall ?? 1), plant.size);
      matrix.compose(at.set(plant.x, plant.y, plant.z), turn, scale);
      mesh.setMatrixAt(i, matrix);
      tint.set(plant.tint).toArray(tints, i * 3);
    }
    if (!plain) geometry.setAttribute('iTint', new InstancedBufferAttribute(tints, 3));
    mesh.receiveShadow = true;
    mesh.boundingSphere = this.bounds.clone();
    this.owned.push(geometry, mesh);
    this.inner.add(mesh);
    this.plants.push({ mesh, count: plants.length, untilM });
    return mesh;
  }

  /** Nothing is put down where somebody works or walks. */
  private readonly isFree = (x: number, z: number): boolean => {
    const { people, things } = this;
    return (
      things.every((thing) => {
        const { rightM, roadM } = SCENE_THINGS[thing.kind];
        return Math.hypot(thing.rightM - x, thing.outM - z) > Math.hypot(rightM, roadM) + 0.7;
      }) &&
      people.every(({ rightM, outM, walkTo }) => {
        const [dx, dz] = walkTo ? [walkTo.rightM - rightM, walkTo.outM - outM] : [0, 0];
        const t = ((x - rightM) * dx + (z - outM) * dz) / Math.max(1e-6, dx * dx + dz * dz);
        const k = Math.max(0, Math.min(1, t));
        return Math.hypot(x - rightM - dx * k, z - outM - dz * k) > 1.5;
      })
    );
  };

  /** Between the shafts of the cart. */
  private addBuffalo(standM: (x: number, z: number) => number): void {
    const cart = this.things.find((thing) => thing.kind === 'buffalo-cart');
    if (!cart) return;
    const turn = ((cart.turnDeg ?? 0) * Math.PI) / 180;
    const x = cart.rightM + Math.sin(turn) * 1;
    const z = cart.outM - Math.cos(turn) * 1;
    const batch = new LifeBatch(buffalo(), this.shared.life, 1, true);
    batch.mesh.boundingSphere = this.bounds.clone();
    batch.mesh.frustumCulled = true;
    const at = new Matrix4().compose(
      new Vector3(x, standM(x, z), z),
      new Quaternion().setFromAxisAngle(UP, -turn),
      new Vector3(0.92, 0.92, 0.92),
    );
    this.owned.push(batch);
    this.inner.add(batch.mesh);
    this.buffalo = { batch, at };
  }

  private addSmoke(floorM: (x: number, z: number) => number): void {
    const { placed, group, shared, inner } = this;
    if (!placed.smoke) return;
    const { smoke } = placed.smoke;
    const { tallM = SMOKE_HEIGHT_M } = smoke;
    // The fire below it may have moved to another tread.
    const fire = placed.things.findIndex(
      ({ thing }) => thing.rightM === smoke.rightM && thing.outM === smoke.outM,
    );
    const { rightM, outM } = this.things[fire] ?? smoke;
    // Puffs always face the camera, so their mesh must not be turned with the scene.
    const drift = new Vector3(SMOKE_LEAN.x, 0, SMOKE_LEAN.z)
      .multiplyScalar(tallM)
      .applyQuaternion(inner.quaternion);
    const material = createSmokeMaterial(smoke, drift.x, drift.z);
    const column = new Mesh(shared.smoke, material);
    column.position
      .set(rightM, floorM(rightM, outM) + smoke.fromM, outM)
      .applyQuaternion(inner.quaternion);
    this.owned.push(material);
    group.add(column);
  }

  /** Returns how many people are on show. */
  update(timeS: number, view: RoadsideSceneFrame, awayM: number): number {
    const { rider, dtS, detail = 1 } = view;
    for (const { mesh, count, untilM } of this.plants) {
      // The list is evenly mixed, so any part of it still covers the whole scene, and a few more of
      // them with every metre are not seen to appear.
      const near = Math.min(1, Math.max(0, 1 - awayM / untilM) / 0.6);
      const share = untilM === Infinity ? 1 : near * Math.max(0.3, detail);
      mesh.count = Math.round(count * share);
      mesh.visible = mesh.count > 0;
    }
    this.crowd.group.visible = awayM < PEOPLE_M;
    if (this.buffalo) this.graze(timeS, awayM);
    if (!this.crowd.group.visible) return 0;
    const { ground, frame } = this;
    const [sin, cos] = [Math.sin(ground.headingRad), Math.cos(ground.headingRad)];
    const [dx, dy] = [rider.x - ground.x, rider.y - ground.y];
    const [aheadX, aheadY] = [Math.sin(rider.headingRad), Math.cos(rider.headingRad)];
    frame.dtS = dtS;
    frame.rider.x = dx * cos - dy * sin;
    frame.rider.z = -(dx * sin + dy * cos);
    frame.rider.headingX = aheadX * cos - aheadY * sin;
    frame.rider.headingZ = -(aheadX * sin + aheadY * cos);
    frame.guest = awayM < GUEST_M && Math.abs(rider.speedMps) < GUEST_MPS;
    frame.waveM = WAVE_M[ground.kind];
    frame.detail = detail;
    frame.shadows = detail >= 1 && awayM < 110;
    this.crowd.update(timeS, frame);
    return this.crowd.bodies.length;
  }

  private graze(timeS: number, awayM: number): void {
    const { batch, at } = this.buffalo!;
    batch.begin();
    if (awayM < PEOPLE_M) {
      pose.headPitch = -0.25 + 0.2 * Math.sin(timeS * 0.5);
      pose.headYaw = 0.35 * Math.sin(timeS * 0.31);
      pose.tail = 0.5 * Math.sin(timeS * 1.7);
      batch.add(at, pose, 1, HIDE, HIDE);
    }
    batch.end();
  }

  dispose(): void {
    this.steps.return();
    this.crowd.dispose();
    for (const part of this.owned) part.dispose();
    this.group.removeFromParent();
  }
}

const UP = new Vector3(0, 1, 0);
const ONE = new Vector3(1, 1, 1);
const HIDE = new Color('#6d6470');
const pose = restPose();

function merged(pieces: BufferGeometry[]): BufferGeometry {
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return geometry;
}

const PLINTH_EDGE_M = 0.3;
/** Stalls and tables stand level on a slope; whatever is small enough follows the ground. */
function plinthOf(thing: SceneThing, standM: (x: number, z: number) => number): Plinth[] {
  if (!thing.kind.endsWith('stall')) return [];
  const { rightM, roadM } = SCENE_THINGS[thing.kind];
  const [halfX, halfZ] = [rightM + PLINTH_EDGE_M, roadM + PLINTH_EDGE_M];
  const heights = [-1, 0, 1].flatMap((side) =>
    [-1, 0, 1].map((deep) => standM(thing.rightM + side * halfX, thing.outM + deep * halfZ)),
  );
  const [low, topM] = [Math.min(...heights), Math.max(...heights)];
  if (topM - low < PLINTH_FROM_M) return [];
  return [{ x: thing.rightM, z: thing.outM, halfX, halfZ, topM: topM + 0.03 }];
}
/** Dry stone under a stall, deep enough for the lowest corner. */
function plinthGeometry({ x, z, halfX, halfZ, topM }: Plinth): BufferGeometry {
  const s = new Sculpt();
  const deepM = 2.4;
  s.add(
    box(halfX * 2 - 0.12, deepM, halfZ * 2 - 0.12, [x, topM - 0.08 - deepM / 2, z]),
    VILLAGE.stoneDark,
  );
  // Filled up with the same earth that everybody treads all around.
  s.add(box(halfX * 2, 0.1, halfZ * 2, [x, topM - 0.05, z]), '#cdaf7e');
  const geometry = s.build();
  geometry.setAttribute(
    'cloth',
    new BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 2), 2),
  );
  return geometry;
}
