import {
  besideRoad,
  SCENE_PERSON_RADIUS_M,
  SCENE_THINGS,
  sampleRouteAt,
  tileCoordAt,
  tileKey,
} from '@phuot/shared';
import type { PlacedScene, ScenePlace, Vec2 } from '@phuot/shared';
import { haGiangNetwork, haGiangRoadsideScenes } from '@phuot/content';
import type { HaGiangSites, RoadsideTrip } from '@phuot/content';
import { Group, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ToonMaterial } from '../look/toon';
import { LifeMaterials } from './life-rig';
import {
  createSceneMaterial,
  createSmokeGeometry,
  createSmokeMaterial,
} from './roadside-scene-material';
import { sceneThingGeometry } from './roadside-scene-models';
import { SceneActor } from './roadside-scene-people';
import { createTerraceGeometry } from './roadside-scene-terrace';
import type { TerraceStation } from './roadside-scene-terrace';
import type { TerrainStreamer } from './streamers';
import { hasSurfaceSampler, surfaceSamplerOf } from './surface-sampler';

/** Smoke and kites are for riders who are still ten seconds away. */
const SHOW_M = 560;
/** People are a few pixels tall here, and their work can no longer be told. */
const PEOPLE_M = 330;
/** Built one piece per frame long before anybody can see it. */
const PREPARE_M = 760;
const DROP_M = 950;
/** On the road the bike covers 33 m per second, so whoever waves has to start early. */
const GREET_M = 130;
/** Somebody who has stopped here is still a guest, even just past the place. */
const GUEST_M = 16;
const GUEST_MPS = 1.5;
/** A verge a little below the road is walked down to; a real drop gets a terrace. */
const TERRACE_FROM_M = 1.25;
/** Tables and stalls would float on one side of a slope steeper than this. */
const UNEVEN_M = 0.6;
/** Below the asphalt, which is drawn 0.15 m above the surveyed line. */
const TERRACE_LIFT_M = -0.02;
const TERRACE_INNER_M = 3.75;
const TERRACE_STEP_M = 1.1;
const TERRACE_EDGE_M = 0.45;

export interface RoadsideSceneFrame {
  /** 0 while the ride is paused. */
  dtS: number;
  rider: Vec2 & { headingRad: number; speedMps: number };
  terrain: Pick<TerrainStreamer, 'meshes'>;
  hidden?: boolean;
}

/** The part of a ride that decides what waits beside the road. */
export interface SceneTrip extends Pick<RoadsideTrip, 'seed' | 'seasonId'> {
  difficulty: { id: RoadsideTrip['difficultyId'] };
}

/** One place with its people and things; built step by step, freed as a whole. */
class SceneModel {
  readonly group = new Group();
  readonly people: SceneActor[] = [];
  ready = false;
  private readonly placed: PlacedScene;
  private readonly shared: Shared;
  private readonly steps: Generator<undefined, void>;
  private readonly owned: { dispose(): void }[] = [];
  private readonly bodies = new Group();
  private terrain: RoadsideSceneFrame['terrain'];

  constructor(placed: PlacedScene, shared: Shared, terrain: RoadsideSceneFrame['terrain']) {
    this.placed = placed;
    this.shared = shared;
    this.group.visible = false;
    this.group.position.set(placed.x, placed.roadM, -placed.y);
    this.group.add(this.bodies);
    this.terrain = terrain;
    this.steps = this.build();
  }

  /** The next small piece of work, a few milliseconds at most. */
  step(terrain: RoadsideSceneFrame['terrain']): void {
    this.terrain = terrain;
    if (!this.ready && this.steps.next().done) this.ready = true;
  }

  private *build(): Generator<undefined, void> {
    const { placed, shared, group } = this;
    const seed = Math.round(placed.spot.distM);
    const ground = (at: Vec2) => groundAt(this.terrain, at);
    // Tiles around the rider arrive in their own time, and reading one for the first time is work.
    const reach = [...placed.people, ...placed.things, ...terraceEdges(placed)];
    for (const at of reach)
      while (!isGrounded(this.terrain, at)) {
        const mesh = this.terrain.meshes.get(tileKey(tileCoordAt(at)));
        if (mesh) surfaceSamplerOf(mesh);
        yield;
      }
    const dropM = Math.max(
      ...[...placed.people, ...placed.things].map((at) => at.roadM - (ground(at) ?? at.roadM)),
    );
    const terraced =
      dropM > TERRACE_FROM_M ||
      placed.things.some((at) => {
        const heights = corners(at).map((corner) => ground(corner) ?? at.roadM);
        return Math.max(...heights) - Math.min(...heights) > UNEVEN_M;
      });
    const standM = (at: ScenePlace) =>
      (terraced ? at.roadM + TERRACE_LIFT_M : (ground(at) ?? at.roadM)) - placed.roadM;
    const local = (at: ScenePlace) => new Vector3(at.x - placed.x, standM(at), placed.y - at.y);

    for (const [i, at] of placed.people.entries()) {
      const actor = new SceneActor(
        at.person,
        shared.life,
        local(at),
        at.headingRad,
        i * 1.7 + (seed % 7),
      );
      this.people.push(actor);
      this.bodies.add(actor.object);
      yield;
    }

    const pieces: BufferGeometry[] = [];
    try {
      for (const [i, at] of placed.things.entries()) {
        const where = new Matrix4().compose(
          local(at),
          new Quaternion().setFromAxisAngle(UP, -at.headingRad),
          new Vector3(1, 1, 1),
        );
        pieces.push(sceneThingGeometry(at.thing, seed + i * 31, where));
        yield;
      }
      this.show(mergeGeometries(pieces), shared.things);
    } finally {
      for (const piece of pieces) piece.dispose();
    }
    yield;

    if (terraced) {
      this.show(createTerraceGeometry(terraceStations(placed, ground), seed), shared.stone);
      yield;
    }
    if (placed.smoke) {
      const { smoke, headingRad } = placed.smoke;
      // Drifts off behind the fire, never over the road.
      const [away, along] = [8, seed % 20 < 10 ? 6 : -6];
      const material = createSmokeMaterial(
        smoke,
        -Math.sin(headingRad) * away + Math.cos(headingRad) * along,
        Math.cos(headingRad) * away + Math.sin(headingRad) * along,
      );
      const column = new Mesh(shared.smoke, material);
      column.position.copy(local(placed.smoke));
      column.position.y += smoke.fromM;
      this.owned.push(material);
      group.add(column);
    }
  }

  private show(geometry: BufferGeometry, material: ToonMaterial): void {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    this.owned.push(geometry);
    this.group.add(mesh);
  }

  /** Returns how many people are on show. */
  update(timeS: number, { rider, dtS }: RoadsideSceneFrame, awayM: number): number {
    this.bodies.visible = awayM < PEOPLE_M;
    if (!this.bodies.visible) return 0;
    const guest = awayM < GUEST_M && Math.abs(rider.speedMps) < GUEST_MPS;
    const aheadX = Math.sin(rider.headingRad);
    const aheadY = Math.cos(rider.headingRad);
    for (let i = 0; i < this.people.length; i++) {
      const at = this.placed.people[i]!;
      const dx = rider.x - at.x;
      const dy = rider.y - at.y;
      const passed = dx * aheadX + dy * aheadY > 0;
      this.people[i]!.update(timeS, dtS, Math.atan2(dx, dy), guest || (!passed && awayM < GREET_M));
    }
    return this.people.length;
  }

  dispose(): void {
    this.steps.return();
    for (const person of this.people) person.dispose();
    for (const part of this.owned) part.dispose();
    this.group.removeFromParent();
  }
}

interface Shared {
  readonly life: LifeMaterials;
  readonly things: ToonMaterial;
  readonly stone: ToonMaterial;
  readonly smoke: BufferGeometry;
}

/** What waits beside the road on this trip: stalls, children, harvesters, and their smoke. */
export class RoadsideSceneLayer {
  readonly group = new Group();
  /** Scenes of the trip being ridden; the same array until the trip changes. */
  scenes: readonly PlacedScene[] = [];
  /** People on show right now. */
  count = 0;
  private readonly sites: HaGiangSites;
  private trip: RoadsideTrip | undefined;
  private readonly models = new Map<PlacedScene, SceneModel>();
  private readonly shared: Shared = {
    life: new LifeMaterials(),
    things: createSceneMaterial(),
    stone: new ToonMaterial({ vertexColors: true }),
    smoke: createSmokeGeometry(),
  };
  private timeS = 0;

  constructor(sites: HaGiangSites) {
    this.sites = sites;
  }

  /** Continuing a saved trip or joining a room changes the trip after the world was built. */
  follow({ seed, seasonId, difficulty }: SceneTrip): readonly PlacedScene[] {
    const { trip } = this;
    if (trip?.seed === seed && trip.seasonId === seasonId && trip.difficultyId === difficulty.id)
      return this.scenes;
    this.trip = { seed, seasonId, difficultyId: difficulty.id };
    this.clear();
    this.scenes = haGiangRoadsideScenes(this.trip, this.sites);
    return this.scenes;
  }

  update(frame: RoadsideSceneFrame): void {
    const { rider, terrain } = frame;
    this.group.visible = !frame.hidden;
    this.count = 0;
    if (frame.hidden) return;
    this.timeS += frame.dtS;
    let mayBuild = true;
    for (const scene of this.scenes) {
      const awayM = Math.hypot(rider.x - scene.x, rider.y - scene.y);
      let model = this.models.get(scene);
      if (!model) {
        if (awayM > PREPARE_M) continue;
        model = new SceneModel(scene, this.shared, terrain);
        this.models.set(scene, model);
        this.group.add(model.group);
      } else if (awayM > DROP_M) {
        model.dispose();
        this.models.delete(scene);
        continue;
      }
      if (!model.ready && mayBuild) {
        mayBuild = false;
        model.step(terrain);
      }
      model.group.visible = model.ready && awayM < SHOW_M;
      if (model.group.visible) this.count += model.update(this.timeS, frame, awayM);
    }
  }

  private clear(): void {
    for (const model of this.models.values()) model.dispose();
    this.models.clear();
    this.count = 0;
  }

  dispose(): void {
    this.clear();
    this.shared.life.dispose();
    this.shared.things.dispose();
    this.shared.stone.dispose();
    this.shared.smoke.dispose();
  }
}

const UP = new Vector3(0, 1, 0);

function groundAt(terrain: RoadsideSceneFrame['terrain'], at: Vec2): number | undefined {
  const mesh = terrain.meshes.get(tileKey(tileCoordAt(at)));
  return mesh && hasSurfaceSampler(mesh) ? surfaceSamplerOf(mesh)(at.x, -at.y) : undefined;
}
function isGrounded(terrain: RoadsideSceneFrame['terrain'], at: Vec2): boolean {
  const mesh = terrain.meshes.get(tileKey(tileCoordAt(at)));
  return mesh !== undefined && hasSurfaceSampler(mesh);
}

/** Outline of the room a thing takes up on the ground. */
function corners({ x, y, headingRad, thing }: PlacedScene['things'][number]): Vec2[] {
  const { rightM, roadM } = SCENE_THINGS[thing.kind];
  const [sin, cos] = [Math.sin(headingRad), Math.cos(headingRad)];
  return [-1, 1].flatMap((right) =>
    [-1, 1].map((front) => ({
      x: x + right * rightM * cos + front * roadM * sin,
      y: y - right * rightM * sin + front * roadM * cos,
    })),
  );
}

/** Along the road from one end of the scene to the other, and out to its furthest piece. */
function terraceExtent({ spot, people, things }: PlacedScene) {
  const pieces = [
    ...people.map(({ person }) => ({
      ...person,
      halfM: SCENE_PERSON_RADIUS_M,
      deepM: SCENE_PERSON_RADIUS_M,
    })),
    ...things.map(({ thing }) => {
      const { rightM, roadM } = SCENE_THINGS[thing.kind];
      const turn = ((thing.turnDeg ?? 0) * Math.PI) / 180;
      const [cos, sin] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
      return { ...thing, halfM: cos * rightM + sin * roadM, deepM: cos * roadM + sin * rightM };
    }),
  ];
  const ends = pieces.flatMap(({ rightM, halfM }) => [
    spot.side * (rightM - halfM),
    spot.side * (rightM + halfM),
  ]);
  return {
    fromM: Math.min(...ends) - TERRACE_EDGE_M,
    toM: Math.max(...ends) + TERRACE_EDGE_M,
    outM: Math.max(...pieces.map(({ outM, deepM }) => outM + deepM)) + TERRACE_EDGE_M,
  };
}
function* terraceSections(scene: PlacedScene) {
  const { fromM, toM, outM } = terraceExtent(scene);
  const { segmentId, side } = scene.spot;
  const road = haGiangNetwork.segments.find(({ id }) => id === segmentId);
  if (!road) throw new Error(`Unknown road: ${segmentId}`);
  const steps = Math.ceil((toM - fromM) / TERRACE_STEP_M);
  for (let i = 0; i <= steps; i++) {
    const distM = scene.distM + fromM + ((toM - fromM) * i) / steps;
    yield {
      inner: besideRoad(road.points, distM, side * TERRACE_INNER_M),
      outer: besideRoad(road.points, distM, side * outM),
      roadM: sampleRouteAt(road.points, distM).elevM,
    };
  }
}
const terraceEdges = (scene: PlacedScene): Vec2[] =>
  [...terraceSections(scene)].flatMap(({ inner, outer }) => [inner, outer]);

function terraceStations(
  scene: PlacedScene,
  ground: (at: Vec2) => number | undefined,
): TerraceStation[] {
  return Array.from(terraceSections(scene), ({ inner, outer, roadM }) => {
    const topM = roadM + TERRACE_LIFT_M - scene.roadM;
    const at = ({ x, y }: Vec2) => new Vector3(x - scene.x, topM, scene.y - y);
    const lowest = Math.min(ground(inner) ?? roadM, ground(outer) ?? roadM);
    return { inner: at(inner), outer: at(outer), footM: Math.min(topM, lowest - scene.roadM) };
  });
}
