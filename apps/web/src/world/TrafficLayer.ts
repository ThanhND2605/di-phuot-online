import {
  advance,
  createTraffic,
  followVehicle,
  haltVehicle,
  moveOverM,
  roadAheadM,
  skyAt,
  stepTraffic,
  timeOfDay,
  TRAFFIC_MAX_VEHICLES,
  trafficDensity,
  uTurn,
  VEHICLE_KINDS,
  vehicleStance,
  zoneWeights,
} from '@phuot/shared';
import type {
  NearVehicle,
  NetPos,
  RoadNetwork,
  SeasonId,
  TrafficContext,
  TrafficState,
  Vehicle,
  VehicleKind,
  VehiclePose,
  VehicleProfile,
  VehicleTrack,
} from '@phuot/shared';
import { haGiangLifeRules, haGiangMarketDays, haGiangSoundZones } from '@phuot/content';
import { Color, Frustum, Group, Matrix4, Object3D, Sphere, Vector3 } from 'three';
import type { Camera } from 'three';
import { LifeBatch, LifeMaterials, restPose, type LifePoseFrame } from './life-rig';
import type { LifeRider } from './LifeLayer';
import type { RoadStreamer } from './streamers';
import { TrafficGlow } from './traffic-glow';
import { vehicleModels } from './traffic-models';

/** Matches RoadStreamer: the asphalt is drawn a little above the surveyed line. */
const ROAD_LIFT_M = 0.15;
/** Steepest step on or off a junction patch, in metres of height per metre driven. */
const PATCH_GRADE = 0.5;
/** Junction patches may slope sideways; most a lorry tips with them, and how fast per metre driven. */
const MAX_ROLL_RAD = 0.5;
const ROLL_RAD_PER_M = 0.12;
const GROW_S = 1.2;
const DECIDE_S = 0.5;
/** Jumps that mean fast travel, a rescue or a rest rather than riding. */
const CUT_MOVE_M = 200;
const CUT_CLOCK_MIN = 10;
/** SkyWeather's shadow map ends 70 m from the rider; past this a shadow is only a few pixels. */
const SHADOW_M = 60;
/** Room for every vehicle on the road plus those still shrinking out of the picture. */
const CAPACITY = 2 * TRAFFIC_MAX_VEHICLES;
const DEBUG_AHEAD_M = 90;
/** Same moment as the player's own headlight. */
const DARK_BELOW = 0.3;
const LEAN_GAIN = 1.4;
const MAX_LEAN_RAD = 0.38;
const LEAN_S = 0.25;
const GRAVITY = 9.81;
/** Oncoming drivers pull over for a rider near the middle: from how far away, and how fast. */
const MOVE_OVER_FROM_M = 90;
const MOVE_OVER_MPS = 2;
/** "Nháy đèn": two quick flashes, a pause, and again. */
const FLASH_CYCLE_S = 1.1;
const FLASH_ON_S = [
  [0, 0.2],
  [0.36, 0.56],
] as const;

/** Cosine of the widest angle off the nose from which a flash is seen: a little past the side. */
const FLASH_SEEN_FROM = -0.25;

export interface TrafficFrame {
  /** 0 while the ride is paused. */
  dtS: number;
  rider: LifeRider;
  scene: { clockMin: number; raining: boolean; seasonId: SeasonId };
  /** Places blocked by a herd. */
  holds: TrafficContext['holds'];
  /** Set while the rider is on or beside the asphalt. */
  riderLateralM?: number | undefined;
  roads: Pick<RoadStreamer, 'junctionHeightAt'>;
  hidden?: boolean;
}
/** What the rider can brake for or collide with. Positions are those on the screen. */
export interface ActiveVehicle extends NearVehicle {
  readonly id: number;
  readonly kind: VehicleKind;
  readonly profile: VehicleProfile;
  readonly pose: VehiclePose;
  /** Where it was drawn in the previous frame. */
  readonly before: VehiclePose;
  readonly speedMps: number;
  readonly flashing: boolean;
}
interface Actor extends ActiveVehicle {
  track: VehicleTrack;
  at: NetPos;
  pose: VehiclePose;
  before: VehiclePose;
  speedMps: number;
  flashing: boolean;
  /** Still on the road; otherwise only shrinking out of the picture. */
  present: boolean;
  grown: number;
  awayM: number;
  /** Pulled over to the verge by this much. */
  asideM: number;
  elevM: number;
  pitchRad: number;
  leanRad: number;
  /** How far the drawn junction under each axle lies above the surveyed road. */
  patchFrontM: number;
  patchRearM: number;
  /** Right side up, following a junction that slopes sideways. */
  rollRad: number;
  readonly body: LifePoseFrame;
  readonly load: number;
  readonly paint: Color;
  readonly trim: Color;
}

/** Whether a flashing headlight is lit at this moment; vehicles do not blink in step. */
export function flashLit(timeS: number, id: number): boolean {
  const t = (timeS + id * 0.37) % FLASH_CYCLE_S;
  return FLASH_ON_S.some(([from, to]) => t >= from && t < to);
}

const pick = (list: readonly string[], roll: number): string => {
  const chosen = list[roll % list.length];
  if (!chosen) throw new Error('A vehicle needs at least one colour');
  return chosen;
};
/** Scrambled so that neighbours in the queue rarely look alike. */
const hash = (seed: number, id: number): number =>
  Math.imul(Math.imul(id + 1, 0x9e3779b1) ^ seed, 0x85ebca6b) >>> 8;

export class TrafficLayer {
  readonly group = new Group();
  private readonly network: RoadNetwork;
  private readonly profiles: ReadonlyMap<VehicleKind, VehicleProfile>;
  private readonly materials = new LifeMaterials();
  private readonly batches = new Map<VehicleKind, LifeBatch>();
  private readonly shadowed = new Map<VehicleKind, number>();
  private readonly glow = new TrafficGlow(4 * CAPACITY);
  private readonly actors: Actor[] = [];
  private readonly active: Actor[] = [];
  private state: TrafficState;
  private seed: number;
  private timeS = 0;
  private sinceDecideS = Infinity;
  private density = 0;
  private dark = false;
  private lastX = NaN;
  private lastY = NaN;
  private lastClockMin = NaN;
  private readonly marketDay = { day: -1, zoneIds: [] as string[] };
  private readonly transform = new Object3D();
  private readonly frustum = new Frustum();
  private readonly viewMatrix = new Matrix4();
  private readonly bounds = new Sphere();
  private readonly lamp = new Vector3();
  private readonly headlight = new Color('#ffe9a6');
  private readonly flash = new Color('#ffd84a');
  private readonly flashCore = new Color('#fffbe6');
  private readonly tailLight = new Color('#ff4b3a');
  flashing = 0;
  /** Metres to the nearest vehicle as the crow flies, negative once it is behind the rider. */
  nearestM: number | undefined;

  constructor(network: RoadNetwork, seed: number) {
    this.network = network;
    this.seed = seed;
    this.state = createTraffic(seed);
    this.profiles = new Map(haGiangLifeRules.vehicles.map((profile) => [profile.kind, profile]));
    this.transform.rotation.order = 'YXZ';
    for (const kind of VEHICLE_KINDS) {
      const batch = new LifeBatch(vehicleModels[kind].build(), this.materials, CAPACITY, true);
      const { mesh } = batch;
      let drawn = 0;
      // Near vehicles come first in the batch, so the shadow pass can stop after them.
      mesh.onBeforeShadow = () => {
        drawn = mesh.count;
        mesh.count = this.shadowed.get(kind) ?? 0;
      };
      mesh.onAfterShadow = () => {
        mesh.count = drawn;
      };
      this.batches.set(kind, batch);
      this.group.add(mesh);
    }
    this.group.add(this.glow.mesh);
  }

  get count(): number {
    return this.active.length;
  }

  /** Kinds on the road in order of appearance, for telemetry. */
  get kinds(): string {
    return this.active.map((actor) => actor.kind).join(',');
  }

  /** Vehicles on the road where they are drawn, for collisions and the autopilot. */
  get vehicles(): readonly ActiveVehicle[] {
    return this.active;
  }

  /** Continuing a saved trip changes the seed after the world was built. */
  setSeed(seed: number) {
    if (seed === this.seed) return;
    this.seed = seed;
    this.clear(createTraffic(seed));
  }

  private clear(state: TrafficState) {
    this.state = state;
    this.actors.length = this.active.length = 0;
    this.sinceDecideS = Infinity;
  }

  /** Debug: one oncoming vehicle on the road ahead of the rider. */
  force(kind: VehicleKind, rider: LifeRider) {
    const { segmentId, distM, dir } = rider;
    const { pos } = advance(this.network, { segmentId, distM, dir }, DEBUG_AHEAD_M);
    const vehicle: Vehicle = {
      ...uTurn(pos),
      id: this.state.nextId,
      kind,
      speedMps: this.profileOf(kind).cruiseMps,
      flashing: false,
    };
    this.state = {
      ...this.state,
      vehicles: [...this.state.vehicles.slice(1 - TRAFFIC_MAX_VEHICLES), vehicle],
      nextId: this.state.nextId + 1,
    };
  }

  /** Somebody ran into it. */
  halt(id: number) {
    this.state = haltVehicle(this.state, id);
    for (const actor of this.actors) if (actor.id === id) actor.speedMps = 0;
  }

  update(frame: TrafficFrame & { camera: Camera }) {
    this.move(frame);
    this.show(frame.camera);
  }

  /** Drives everybody on. Drawing waits until the camera knows where the rider ended up. */
  move(frame: TrafficFrame) {
    const { dtS, rider, scene } = frame;
    this.group.visible = !frame.hidden;
    if (frame.hidden) return;
    // The picture was cut, so everybody may be replaced at once.
    if (Math.hypot(rider.x - this.lastX, rider.y - this.lastY) > CUT_MOVE_M)
      this.clear(createTraffic(this.state.rngSeed));
    this.lastX = rider.x;
    this.lastY = rider.y;
    this.timeS += dtS;
    this.sinceDecideS += dtS;
    const clockCut = !(Math.abs(scene.clockMin - this.lastClockMin) <= CUT_CLOCK_MIN);
    if (clockCut || this.sinceDecideS >= DECIDE_S) this.decide(rider, scene);
    if (dtS > 0)
      this.state = stepTraffic(this.state, {
        network: this.network,
        rider,
        dtS,
        density: this.density,
        vehicles: haGiangLifeRules.vehicles,
        holds: frame.holds,
        ...(frame.riderLateralM === undefined ? {} : { riderLateralM: frame.riderLateralM }),
      });
    this.follow(dtS, rider, frame.riderLateralM, frame.roads);
  }

  show(camera: Camera) {
    if (this.group.visible) this.draw(camera);
  }

  private decide(rider: LifeRider, { clockMin, raining, seasonId }: TrafficFrame['scene']) {
    this.sinceDecideS = 0;
    this.lastClockMin = clockMin;
    const { day } = timeOfDay(clockMin);
    if (day !== this.marketDay.day) {
      this.marketDay.day = day;
      this.marketDay.zoneIds = haGiangMarketDays(day);
    }
    const { segmentId, distM } = rider;
    this.density = trafficDensity({
      village: zoneWeights(haGiangSoundZones, segmentId, distM).village,
      clockMin,
      raining,
      season: seasonId,
      market: haGiangSoundZones.some(
        (zone) =>
          zone.segmentId === segmentId &&
          distM > zone.fromM - zone.fadeM &&
          distM < zone.toM + zone.fadeM &&
          this.marketDay.zoneIds.includes(zone.id),
      ),
    });
    this.dark = skyAt(clockMin).dayFactor < DARK_BELOW;
  }

  private profileOf(kind: VehicleKind): VehicleProfile {
    const profile = this.profiles.get(kind);
    if (!profile) throw new Error(`Missing vehicle profile: ${kind}`);
    return profile;
  }

  private createActor(vehicle: Vehicle): Actor {
    const { id, kind } = vehicle;
    const profile = this.profileOf(kind);
    const model = vehicleModels[kind];
    const track = followVehicle(this.network, undefined, vehicle, profile);
    const roll = hash(this.seed, id);
    return {
      id,
      kind,
      profile,
      track,
      at: track.at,
      halfLengthM: profile.halfLengthM,
      pose: track.pose,
      before: track.pose,
      speedMps: vehicle.speedMps,
      flashing: false,
      present: true,
      grown: 0,
      awayM: 0,
      asideM: 0,
      elevM: 0,
      pitchRad: 0,
      leanRad: 0,
      patchFrontM: 0,
      patchRearM: 0,
      rollRad: 0,
      body: restPose(),
      load: 1 + (roll % 3),
      paint: new Color(pick(model.paints, roll >>> 3)),
      trim: new Color(pick(model.trims, roll >>> 9)),
    };
  }

  /** Moves the drawn vehicles to where the rules say they are now. */
  private follow(
    dtS: number,
    rider: LifeRider,
    riderLateralM: number | undefined,
    roads: TrafficFrame['roads'],
  ) {
    for (const actor of this.actors) actor.present = false;
    for (const vehicle of this.state.vehicles) {
      let actor: Actor | undefined;
      for (const known of this.actors) if (known.id === vehicle.id) actor = known;
      const fresh = !actor;
      if (!actor) {
        actor = this.createActor(vehicle);
        this.actors.push(actor);
      }
      actor.present = true;
      actor.speedMps = vehicle.speedMps;
      actor.flashing = vehicle.flashing;
      const model = vehicleModels[actor.kind];
      const before = actor.pose;
      actor.track = followVehicle(this.network, actor.track, vehicle, actor.profile);
      actor.at = actor.track.at;
      const pose = this.pullOver(actor, dtS, rider, riderLateralM);
      actor.before = before;
      actor.pose = pose;
      const movedM = Math.hypot(pose.x - before.x, pose.y - before.y);
      this.stand(actor, roads, fresh ? Infinity : movedM);
      if (dtS <= 0) continue;
      // Forward is -z, so a wheel that rolls forward turns the negative way.
      actor.body.legA = (actor.body.legA - movedM / model.wheelRadiusM) % (2 * Math.PI);
      if (!model.leans) continue;
      const turn = pose.headingRad - before.headingRad;
      const yawRate = Math.atan2(Math.sin(turn), Math.cos(turn)) / dtS;
      const wanted = Math.atan((LEAN_GAIN * yawRate * actor.speedMps) / GRAVITY);
      const leanRad = Math.max(-MAX_LEAN_RAD, Math.min(MAX_LEAN_RAD, wanted));
      actor.leanRad += (leanRad - actor.leanRad) * (1 - Math.exp(-dtS / LEAN_S));
    }

    this.active.length = 0;
    let kept = 0;
    for (const actor of this.actors) {
      const step = dtS / GROW_S;
      actor.grown = actor.present
        ? Math.min(1, actor.grown + step)
        : Math.max(0, actor.grown - step);
      if (!actor.present && actor.grown === 0) continue;
      this.actors[kept++] = actor;
      actor.awayM = Math.hypot(actor.pose.x - rider.x, actor.pose.y - rider.y);
      if (actor.present) this.active.push(actor);
    }
    this.actors.length = kept;
    this.report(rider);
  }

  private pullOver(
    actor: Actor,
    dtS: number,
    rider: LifeRider,
    riderLateralM: number | undefined,
  ): VehiclePose {
    const { track, profile, at } = actor;
    const { pose } = track;
    const meets =
      riderLateralM !== undefined &&
      at.segmentId === rider.segmentId &&
      at.dir !== rider.dir &&
      Math.hypot(pose.x - rider.x, pose.y - rider.y) < MOVE_OVER_FROM_M;
    const wantedM = meets ? moveOverM(profile, -riderLateralM) : 0;
    const stepM = MOVE_OVER_MPS * dtS;
    actor.asideM = Math.max(actor.asideM - stepM, Math.min(actor.asideM + stepM, wantedM));
    if (actor.asideM === 0) return pose;
    return {
      ...pose,
      x: pose.x + Math.cos(pose.headingRad) * actor.asideM,
      y: pose.y - Math.sin(pose.headingRad) * actor.asideM,
      lateralM: pose.lateralM + actor.asideM,
    };
  }

  /** Both axles on the asphalt as drawn, junction patches included. */
  private stand(actor: Actor, roads: TrafficFrame['roads'], movedM: number) {
    const { track, pose } = actor;
    const model = vehicleModels[actor.kind];
    const sin = Math.sin(pose.headingRad);
    const cos = Math.cos(pose.headingRad);
    const stepM = movedM * PATCH_GRADE;
    const patchM = (axleM: number, roadM: number, beforeM: number) => {
      const drawnM = roads.junctionHeightAt(pose.x + sin * axleM, pose.y + cos * axleM);
      const wantedM = drawnM === undefined ? 0 : drawnM - ROAD_LIFT_M - roadM;
      return Math.max(beforeM - stepM, Math.min(beforeM + stepM, wantedM));
    };
    const frontM = roadAheadM(this.network, track, model.frontAxleM);
    const rearM = roadAheadM(this.network, track, model.rearAxleM);
    actor.patchFrontM = patchM(model.frontAxleM, frontM, actor.patchFrontM);
    actor.patchRearM = patchM(model.rearAxleM, rearM, actor.patchRearM);
    const stance = vehicleStance(frontM + actor.patchFrontM, rearM + actor.patchRearM, model);
    actor.elevM = stance.elevM + ROAD_LIFT_M;
    actor.pitchRad = stance.pitchRad;
    // Two wheels stand upright on any slope.
    if (model.leans) return;
    const sideM = 0.8 * actor.profile.halfWidthM;
    const right = roads.junctionHeightAt(pose.x + cos * sideM, pose.y - sin * sideM);
    const left = roads.junctionHeightAt(pose.x - cos * sideM, pose.y + sin * sideM);
    const slopeRad =
      right === undefined || left === undefined ? 0 : Math.atan((right - left) / (2 * sideM));
    const wantedRad = Math.max(-MAX_ROLL_RAD, Math.min(MAX_ROLL_RAD, slopeRad));
    const turnRad = movedM * ROLL_RAD_PER_M;
    actor.rollRad = Math.max(actor.rollRad - turnRad, Math.min(actor.rollRad + turnRad, wantedRad));
  }

  private report(rider: LifeRider) {
    this.flashing = 0;
    let nearest: Actor | undefined;
    for (const actor of this.active) {
      if (actor.flashing) this.flashing++;
      if (!nearest || actor.awayM < nearest.awayM) nearest = actor;
    }
    this.nearestM = undefined;
    if (!nearest) return;
    const forwardM =
      (nearest.pose.x - rider.x) * Math.sin(rider.headingRad) +
      (nearest.pose.y - rider.y) * Math.cos(rider.headingRad);
    this.nearestM = forwardM < 0 ? -nearest.awayM : nearest.awayM;
  }

  private draw(camera: Camera) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    for (const batch of this.batches.values()) batch.begin();
    this.glow.begin(camera);
    for (const actor of this.actors) if (actor.awayM <= SHADOW_M) this.drawActor(actor, camera);
    for (const [kind, batch] of this.batches) this.shadowed.set(kind, batch.mesh.count);
    for (const actor of this.actors) if (actor.awayM > SHADOW_M) this.drawActor(actor, camera);
    for (const batch of this.batches.values()) batch.end();
    this.glow.end();
  }

  private drawActor(actor: Actor, camera: Camera) {
    const model = vehicleModels[actor.kind];
    const { x, y, headingRad } = actor.pose;
    this.bounds.center.set(x, actor.elevM + model.heightM / 2, -y);
    this.bounds.radius = model.reachM;
    // Behind the camera only shadows can still be seen, and only from close by.
    if (actor.awayM > SHADOW_M && !this.frustum.intersectsSphere(this.bounds)) return;
    const { transform } = this;
    transform.position.set(x, actor.elevM, -y);
    // Models face -Z; route headings run clockwise, Three's rotations the other way.
    transform.rotation.set(actor.pitchRad, -headingRad, actor.rollRad - actor.leanRad);
    transform.scale.setScalar(actor.grown);
    transform.updateMatrix();
    this.batches
      .get(actor.kind)
      ?.add(transform.matrix, actor.body, actor.load, actor.paint, actor.trim);

    const flash = actor.flashing && flashLit(this.timeS, actor.id);
    if (!this.dark && !flash) return;
    const awayM = this.bounds.center.distanceTo(camera.position);
    // How squarely the front faces the camera: a lamp shines forwards only.
    const facing =
      ((camera.position.x - x) * Math.sin(headingRad) +
        (-camera.position.z - y) * Math.cos(headingRad)) /
      Math.max(awayM, 1);
    if (facing > (flash ? FLASH_SEEN_FROM : 0)) {
      // Grows with distance, or a flash 100 m away would be two pixels wide.
      const radiusM = flash ? Math.max(0.8, awayM * 0.03) : Math.max(0.42, awayM * 0.009);
      const color = flash ? this.flash : this.headlight;
      // A flash is a warning, so it shows at full size from the side as well.
      const seen = flash ? 1 : facing;
      this.addLamps(model.headlight, radiusM, seen, color, actor.grown, camera);
      if (flash)
        this.addLamps(model.headlight, radiusM / 2, seen, this.flashCore, actor.grown, camera);
    } else if (this.dark) {
      const radiusM = Math.max(0.24, awayM * 0.005);
      this.addLamps(model.tailLight, radiusM, -facing, this.tailLight, actor.grown, camera);
    }
  }

  private addLamps(
    [x, y, z]: readonly [number, number, number],
    radiusM: number,
    facing: number,
    color: Color,
    grown: number,
    camera: Camera,
  ) {
    const size = radiusM * grown * Math.min(1, facing * 2.5);
    this.glow.add(this.lamp.set(x, y, z).applyMatrix4(this.transform.matrix), size, color, camera);
    if (x > 0)
      this.glow.add(
        this.lamp.set(-x, y, z).applyMatrix4(this.transform.matrix),
        size,
        color,
        camera,
      );
  }

  dispose() {
    for (const batch of this.batches.values()) batch.dispose();
    this.batches.clear();
    this.materials.dispose();
    this.glow.dispose();
    this.actors.length = this.active.length = 0;
    this.group.clear();
  }
}
