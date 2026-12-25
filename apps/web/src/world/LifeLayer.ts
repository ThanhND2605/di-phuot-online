import {
  besideRoad,
  createReactions,
  createRoadsideLife,
  crossingAnimals,
  greetingAt,
  hail,
  isWaving,
  LIFE_CHUNK_M,
  LIFE_KINDS,
  lifePoseAt,
  sampleRouteAt,
  TERRAIN_CARVE,
  tileCoordAt,
  tileKey,
  timeOfDay,
} from '@phuot/shared';
import type {
  CrossingState,
  HailPerson,
  LifeKind,
  ReactionState,
  RoadNetwork,
  RoadsideLife,
  SeasonId,
} from '@phuot/shared';
import {
  haGiangLifeInput,
  haGiangLifeRules,
  haGiangMarketDays,
  haGiangSoundZones,
} from '@phuot/content';
import type { HaGiangSites } from '@phuot/content';
import { Frustum, Group, Matrix4, Object3D, Sphere, Vector3 } from 'three';
import type { Camera } from 'three';
import { GreetingBubble } from './GreetingBubble';
import { animateBody, createBodies, wrapRad, type Body, type BodyMotion } from './life-body';
import {
  LifeCrowd,
  type CrowdRider,
  type CrowdScene,
  type Herd,
  type Resident,
} from './life-crowd';
import { lifeModels } from './life-models';
import { LifeBatch, LifeMaterials } from './life-rig';
import { hasSurfaceSampler, surfaceSamplerOf } from './SceneryLayer';
import type { TerrainStreamer } from './streamers';

/** Room for the fullest street on the map plus two herds; life-layer.test.ts measures it. */
export const LIFE_CAPACITY: Record<LifeKind, number> = {
  walker: 40,
  child: 56,
  farmer: 24,
  sitter: 24,
  buffalo: 32,
  goat: 48,
  pig: 40,
  dog: 24,
  chicken: 128,
};
const HAIL_REACH_M = 100;
/** Bodies behind the camera stay this close so that their shadows do not blink. */
const SHADOW_KEEP_M = 25;
/** Matches RoadStreamer: the asphalt is drawn a little above the surveyed line. */
const ROAD_LIFT_M = 0.15;
const VERGE_STEP_M = 0.8;
const TURN_FIRST_RAD = 0.4;
/** Small bodies cast a smudge nobody misses, and each casting kind costs a draw call. */
const NO_SHADOW: ReadonlySet<LifeKind> = new Set(['chicken', 'pig', 'dog']);

export interface LifeRider extends CrowdRider {
  headingRad: number;
}
export interface LifeFrame {
  /** 0 while the ride is paused. */
  dtS: number;
  rider: LifeRider;
  scene: { clockMin: number; raining: boolean; seasonId: SeasonId };
  detail: number;
  camera: Camera;
  terrain: Pick<TerrainStreamer, 'meshes'>;
  hidden?: boolean;
}
interface Actor {
  readonly bodies: Body[];
  /** Ground under a stroll, one sample per metre from its near end. */
  track: Float32Array | undefined;
  grounded: boolean;
  timeS: number;
  drawn: CrossingState | undefined;
}

export class LifeLayer {
  readonly group = new Group();
  private readonly materials = new LifeMaterials();
  private readonly batches = new Map<LifeKind, LifeBatch>();
  private readonly crowd: LifeCrowd;
  private readonly sites: HaGiangSites;
  private life: RoadsideLife;
  private seed: number;
  private actors = new WeakMap<Resident | Herd, Actor>();
  private reactions: ReactionState;
  private timeS = 0;
  private horn = false;
  private rider: LifeRider | undefined;
  private bubble: GreetingBubble | undefined;
  private terrain: LifeFrame['terrain'] | undefined;
  private samplerBudget = 0;
  private readonly marketDay = { day: -1, zoneIds: [] as string[] };
  private readonly transform = new Object3D();
  private readonly frustum = new Frustum();
  private readonly viewMatrix = new Matrix4();
  private readonly bounds = new Sphere(new Vector3(), 1.6);
  private readonly mouth = new Vector3();
  private readonly motion: BodyMotion = {
    dtS: 0,
    timeS: 0,
    movedM: 0,
    waving: false,
    headingRad: 0,
    riderBearingRad: 0,
    riderM: 0,
  };
  private speakerDrawn = false;
  people = 0;
  animals = 0;
  waving = 0;
  /** Spoken line on show as "pool.line", empty when nobody speaks. */
  greeting = '';
  herdPhase: CrossingState['phase'] | 'none' = 'none';

  constructor(network: RoadNetwork, seed: number, sites: HaGiangSites) {
    this.sites = sites;
    this.seed = seed;
    this.life = createRoadsideLife(haGiangLifeInput(seed, sites));
    this.reactions = createReactions(seed);
    this.crowd = new LifeCrowd(network, haGiangLifeRules, haGiangSoundZones, this.life);
    this.transform.rotation.order = 'YXZ';
    for (const kind of LIFE_KINDS) {
      const batch = new LifeBatch(
        lifeModels[kind].build(),
        this.materials,
        LIFE_CAPACITY[kind],
        !NO_SHADOW.has(kind),
      );
      this.batches.set(kind, batch);
      this.group.add(batch.mesh);
    }
  }

  /** Continuing a saved trip changes the seed after the world was built. */
  setSeed(seed: number) {
    if (seed === this.seed) return;
    this.seed = seed;
    this.life = createRoadsideLife(haGiangLifeInput(seed, this.sites));
    this.crowd.reset(this.life);
    this.reactions = createReactions(seed);
    this.actors = new WeakMap();
    this.horn = false;
  }

  /** Herds on the asphalt right now. L4 stops the autopilot and handles collisions with them. */
  blockingHerds(): Herd[] {
    return this.crowd.blockingHerds();
  }

  /** The rider waved, or sounded the horn, which also hurries a herd along. */
  greet(horn: boolean) {
    if (!this.rider) return;
    if (horn) this.horn = true;
    const people: HailPerson[] = [];
    for (const resident of this.crowd.residents()) {
      if (resident.grown < 0.5 || resident.awayM > HAIL_REACH_M) continue;
      const actor = this.actors.get(resident);
      if (!actor?.grounded) continue;
      for (const { id, person, x, y } of actor.bodies)
        if (person) people.push({ id, kind: person, x, y });
    }
    this.reactions = hail(this.reactions, { timeS: this.timeS, rider: this.rider, people });
  }

  /** Debug: brings out the next herd along this road and returns where it waits. */
  forceHerd(rider: CrowdRider, lengthM: number): number | undefined {
    const from = Math.floor(rider.distM / LIFE_CHUNK_M);
    for (let index = from; index * LIFE_CHUNK_M < lengthM; index++) {
      const herd = this.life
        .herds(rider.segmentId, index)
        .find((entry) => entry.distM > rider.distM && entry.count >= 4);
      if (!herd) continue;
      this.crowd.forceHerd(herd.id);
      return herd.distM;
    }
    return undefined;
  }

  update(frame: LifeFrame) {
    const { dtS, rider, camera } = frame;
    this.group.visible = !frame.hidden;
    if (frame.hidden) {
      this.people = this.animals = this.waving = 0;
      this.greeting = '';
      return;
    }
    this.rider = rider;
    this.terrain = frame.terrain;
    this.samplerBudget = 1;
    this.timeS += dtS;
    this.crowd.update(dtS, rider, this.crowdScene(frame.scene), frame.detail, this.horn);
    if (dtS > 0) this.horn = false;

    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    for (const batch of this.batches.values()) batch.begin();
    this.people = this.animals = this.waving = 0;
    const speech = greetingAt(this.reactions, this.timeS);
    this.speakerDrawn = false;

    for (const resident of this.crowd.residents()) {
      if (resident.grown <= 0) continue;
      const actor = this.actorOf(resident);
      if (!actor.grounded && !this.groundResident(resident, actor)) continue;
      const strolls = resident.spawn.strollM > 0;
      for (const body of actor.bodies) {
        if (strolls) this.stroll(resident, actor, body, dtS);
        else this.animate(body, dtS, 0, body.restHeadingRad);
        this.draw(body, resident.grown, camera, speech?.id === body.id);
      }
    }
    let nearestM = Infinity;
    this.herdPhase = 'none';
    for (const herd of this.crowd.herds()) {
      if (herd.grown <= 0) continue;
      const actor = this.actorOf(herd);
      this.moveHerd(herd, actor, dtS);
      if (!actor.grounded) continue;
      for (const body of actor.bodies) this.draw(body, herd.grown, camera, false);
      if (herd.awayM < nearestM) {
        nearestM = herd.awayM;
        this.herdPhase = herd.crossing.phase;
      }
    }
    for (const batch of this.batches.values()) batch.end();

    if (speech && this.speakerDrawn) {
      if (!this.bubble) {
        this.bubble = new GreetingBubble();
        this.group.add(this.bubble.sprite);
      }
      this.bubble.show(speech, this.mouth, camera);
      this.greeting = `${speech.pool}.${speech.line}`;
    } else {
      this.bubble?.hide();
      this.greeting = '';
    }
  }

  private crowdScene({ clockMin, raining, seasonId }: LifeFrame['scene']): CrowdScene {
    const { day } = timeOfDay(clockMin);
    if (day !== this.marketDay.day) {
      this.marketDay.day = day;
      this.marketDay.zoneIds = haGiangMarketDays(day);
    }
    return { clockMin, raining, seasonId, marketZoneIds: this.marketDay.zoneIds };
  }

  private actorOf(who: Resident | Herd): Actor {
    const known = this.actors.get(who);
    if (known) return known;
    const { spawn, points, kind } = who;
    let bodies: Body[];
    if ('variant' in spawn) {
      const { headingRad } = lifePoseAt(points, { ...spawn, strollM: 0 }, 0);
      bodies = createBodies({ ...spawn, headingRad });
    } else {
      const { roadHeadingRad } = besideRoad(points, spawn.distM, 0);
      // Head first across the road, a little apart so they do not march in step.
      const across = roadHeadingRad - (spawn.side * Math.PI) / 2;
      bodies = Array.from({ length: spawn.count }, (_, i) => {
        const variant = Math.floor(spawn.rarity * 4096) * 8 + i;
        const [body] = createBodies({
          ...spawn,
          id: `${spawn.id}:${i}`,
          count: 1,
          variant,
          radiusM: 1,
          headingRad: across,
        });
        if (!body) throw new Error('A herd animal needs a body');
        const restHeadingRad = across + 0.35 * Math.sin(body.phase);
        return { ...body, kind, restHeadingRad, headingRad: restHeadingRad };
      });
    }
    const actor: Actor = { bodies, track: undefined, grounded: false, timeS: 0, drawn: undefined };
    this.actors.set(who, actor);
    return actor;
  }

  /** Height of the drawn terrain; undefined until its tile has arrived. */
  private groundAt(x: number, y: number): number | undefined {
    const mesh = this.terrain?.meshes.get(tileKey(tileCoordAt({ x, y })));
    if (!mesh) return undefined;
    // Indexing a new tile takes milliseconds, so never do two in one frame.
    if (!hasSurfaceSampler(mesh) && this.samplerBudget-- <= 0) return undefined;
    return surfaceSamplerOf(mesh)(x, -y);
  }

  /** Slope along the body from the ground under its front and back feet. */
  private pitchAt(
    body: Body,
    headingRad: number,
    height: (x: number, y: number) => number | undefined,
  ) {
    const halfM = (lifeModels[body.kind].wheelbaseM * body.scale) / 2;
    if (halfM === 0) return 0;
    const dx = Math.sin(headingRad) * halfM;
    const dy = Math.cos(headingRad) * halfM;
    const front = height(body.x + dx, body.y + dy);
    const back = height(body.x - dx, body.y - dy);
    return front === undefined || back === undefined ? 0 : Math.atan2(front - back, 2 * halfM);
  }

  private groundResident({ spawn, points }: Resident, actor: Actor): boolean {
    if (spawn.strollM > 0) {
      const track = actor.track ?? new Float32Array(Math.ceil(2 * spawn.strollM) + 2);
      for (let i = 0; i < track.length; i++) {
        const { x, y } = besideRoad(points, spawn.distM - spawn.strollM + i, spawn.lateralM);
        const elevM = this.groundAt(x, y);
        if (elevM === undefined) return false;
        track[i] = elevM;
      }
      actor.track = track;
      const pose = lifePoseAt(points, spawn, 0);
      for (const body of actor.bodies) {
        body.x = pose.x;
        body.y = pose.y;
        body.headingRad = pose.headingRad;
      }
    } else {
      for (const body of actor.bodies) {
        body.x = spawn.x + body.offX;
        body.y = spawn.y + body.offY;
        const elevM = this.groundAt(body.x, body.y);
        if (elevM === undefined) return false;
        body.elevM = elevM;
        body.pitchRad = this.pitchAt(body, body.restHeadingRad, (x, y) => this.groundAt(x, y));
      }
    }
    actor.grounded = true;
    return true;
  }

  private stroll({ spawn, points }: Resident, actor: Actor, body: Body, dtS: number) {
    const track = actor.track;
    if (!track) return;
    const before = lifePoseAt(points, spawn, actor.timeS);
    const waving = isWaving(this.reactions, body.id, this.timeS);
    // Walk only once facing the right way, or the feet would slide sideways through the turn.
    const facing = Math.abs(wrapRad(before.headingRad - body.headingRad)) < TURN_FIRST_RAD;
    if (!waving && (facing || !before.moving)) actor.timeS += dtS;
    const pose = lifePoseAt(points, spawn, actor.timeS);
    const movedM = Math.hypot(pose.x - body.x, pose.y - body.y);
    body.x = pose.x;
    body.y = pose.y;
    const at = Math.max(
      0,
      Math.min(track.length - 1.001, pose.distM - spawn.distM + spawn.strollM),
    );
    const i = Math.floor(at);
    const from = track[i] ?? 0;
    const to = track[i + 1] ?? from;
    body.elevM = from + (to - from) * (at - i);
    if (lifeModels[body.kind].wheelbaseM > 0) {
      const { roadHeadingRad } = besideRoad(points, pose.distM, 0);
      body.pitchRad = Math.atan(to - from) * Math.cos(body.headingRad - roadHeadingRad);
    }
    this.animate(body, dtS, movedM, pose.headingRad);
  }

  private moveHerd(herd: Herd, actor: Actor, dtS: number) {
    const moved = actor.drawn !== herd.crossing || !actor.grounded;
    if (moved) {
      const { spawn, points } = herd;
      let grounded = true;
      for (const [i, { lateralM, alongM }] of crossingAnimals(herd.crossing).entries()) {
        const body = actor.bodies[i];
        if (!body) continue;
        const at = besideRoad(points, spawn.distM + alongM, lateralM);
        const roadM = sampleRouteAt(points, spawn.distM + alongM).elevM + ROAD_LIFT_M;
        const elevM = this.vergeHeight(at.x, at.y, Math.abs(lateralM), roadM);
        if (elevM === undefined) {
          grounded = false;
          continue;
        }
        const movedM = actor.grounded ? Math.hypot(at.x - body.x, at.y - body.y) : 0;
        body.x = at.x;
        body.y = at.y;
        body.elevM = elevM;
        // The camber is flat across the road, which is the way they walk.
        body.pitchRad =
          Math.abs(lateralM) < TERRAIN_CARVE.halfWidthM + VERGE_STEP_M
            ? 0
            : this.pitchAt(body, body.headingRad, (x, y) => this.groundAt(x, y));
        this.animate(
          body,
          dtS,
          movedM,
          movedM > 0 ? at.roadHeadingRad - (spawn.side * Math.PI) / 2 : body.restHeadingRad,
        );
      }
      actor.grounded ||= grounded;
      actor.drawn = herd.crossing;
    } else for (const body of actor.bodies) this.animate(body, dtS, 0, body.restHeadingRad);
  }

  /** Asphalt, then a short ramp down to the terrain, which is drawn lower than the road. */
  private vergeHeight(x: number, y: number, fromCentreM: number, roadM: number) {
    const share = Math.min(1, Math.max(0, (fromCentreM - TERRAIN_CARVE.halfWidthM) / VERGE_STEP_M));
    if (share === 0) return roadM;
    const ground = this.groundAt(x, y);
    return ground === undefined ? undefined : roadM + (ground - roadM) * share;
  }

  private animate(body: Body, dtS: number, movedM: number, headingRad: number) {
    const { motion, rider } = this;
    if (!rider) return;
    motion.dtS = dtS;
    motion.timeS = this.timeS;
    motion.movedM = movedM;
    motion.headingRad = headingRad;
    motion.waving = body.person !== null && isWaving(this.reactions, body.id, this.timeS);
    motion.riderBearingRad = Math.atan2(rider.x - body.x, rider.y - body.y);
    motion.riderM = Math.hypot(rider.x - body.x, rider.y - body.y);
    animateBody(body, motion);
    if (motion.waving) this.waving++;
  }

  private draw(body: Body, grown: number, camera: Camera, speaks: boolean) {
    if (body.person) this.people++;
    else this.animals++;
    const model = lifeModels[body.kind];
    const scale = body.scale * grown;
    if (speaks) {
      this.mouth.set(body.x, body.elevM + model.heightM * scale + 0.25, -body.y);
      this.speakerDrawn = true;
    }
    this.bounds.center.set(body.x, body.elevM + 0.8, -body.y);
    if (
      !this.frustum.intersectsSphere(this.bounds) &&
      this.bounds.center.distanceTo(camera.position) > SHADOW_KEEP_M
    )
      return;
    const { transform } = this;
    transform.position.set(body.x, body.elevM + body.riseM * scale, -body.y);
    // Models face -Z; route headings run clockwise, Three's rotations the other way.
    transform.rotation.set(body.pitchRad, -body.headingRad, 0);
    transform.scale.setScalar(scale);
    transform.updateMatrix();
    this.batches
      .get(body.kind)
      ?.add(transform.matrix, body.pose, body.option, body.cloth, body.accent);
  }

  dispose() {
    for (const batch of this.batches.values()) batch.dispose();
    this.batches.clear();
    this.materials.dispose();
    this.bubble?.dispose();
    this.group.clear();
  }
}
