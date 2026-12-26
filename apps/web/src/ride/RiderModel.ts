import {
  cleanKeepsakes,
  createKeepsakeModels,
  EMPTY_KEEPSAKES,
  KeepsakeFrames,
  wearsScarf,
} from './keepsake-models';
import { DEFAULT_CHARACTER_LOOK, type CharacterLook } from '@phuot/shared';
import type { CrashPose } from './crash-animation';
import type { RideState, RouteSample } from '@phuot/shared';
import { Color, Group } from 'three';
import { clamp, smooth } from '../look/shapes';
import { Person } from '../people/person';
import { BIKE_SEATS, BikeModel, type BikeKind } from './bike-model';

export interface RiderPalette {
  /** Bodywork of the bike. */
  coral: string;
  teal: string;
  /** Backpack. */
  yellow: string;
}
export interface RiderOptions {
  /** Share of the full number of triangles. */
  fineness?: number;
  /** Somebody on the back seat brings no bike along. */
  bike?: boolean;
  bikeKind?: BikeKind;
}

export type TravelPose =
  'solo' | 'driver' | 'passenger' | 'walking' | 'waiting-support' | 'support-ride';

// Stable NPC identity, shared by local and remote support rides.
export const TAXI_LOOK: CharacterLook = {
  ...DEFAULT_CHARACTER_LOOK,
  helmetId: 'half',
  shirtColor: 'lemon',
  helmetColor: 'teal',
};

const WAVE_S = 1.6;

let swapStartedAt = -Infinity;

/** Called only for an accepted handover between an existing pair. */
export function animateTandemSwap() {
  swapStartedAt = performance.now() / 1000;
}

/** Enough for the outlines to stay round from the chase camera. */
export const PLAYER_FINENESS = 0.7;
/** Wheels turn and scarves stream fully from this speed on. */
const WINDY_MPS = 9;
/** Beside the bike, clear of its mirrors. */
const STANDING_SIDE_M = 0.9;
const SEAT_GAP_M = BIKE_SEATS.pillion.seat.z - BIKE_SEATS.rider.seat.z;

export class RiderModel {
  private swapAt = -Infinity;
  private seenSwap = swapStartedAt;
  private pillion?: RiderModel;
  travelPose: TravelPose = 'solo';

  readonly group = new Group();
  private readonly lean = new Group();
  private readonly riderRoot = new Group();
  private readonly tumble = new Group();
  private bike?: BikeModel;
  private bikeKind: BikeKind;
  private readonly palette?: RiderPalette;
  private readonly person: Person;
  private readonly frames: KeepsakeFrames;
  private readonly options: RiderOptions;
  standing = false;
  private poseId: string | null = null;
  private currentLook = DEFAULT_CHARACTER_LOOK;
  private dressed = false;

  private worn: readonly string[] = EMPTY_KEEPSAKES;
  private ownerKeepsakes: readonly string[] = EMPTY_KEEPSAKES;
  private partnerKeepsakes: readonly string[] = EMPTY_KEEPSAKES;
  private decorations?: ReturnType<typeof createKeepsakeModels>;
  private wavedAt = -Infinity;
  private waving = false;
  private rearPassenger = false;
  private tandemFront = false;
  private animatedAt?: number;
  private windy = 0;
  /** Wind the riding pose was last worked out for. */
  private posedWindy = 0;

  get keepsakes(): readonly string[] {
    return this.worn;
  }

  get personalKeepsakes(): readonly string[] {
    return this.travelPose === 'passenger' || this.travelPose === 'support-ride'
      ? (this.pillion?.keepsakes ?? EMPTY_KEEPSAKES)
      : this.keepsakes;
  }

  setKeepsakes(ids: readonly string[]) {
    this.ownerKeepsakes = ids;
    if (this.travelPose === 'passenger' || this.travelPose === 'support-ride') {
      this.pillion?.applyKeepsakes(ids);
    } else this.applyKeepsakes(ids);
  }

  private applyKeepsakes(ids: readonly string[]) {
    if (
      ids === this.worn ||
      (ids.length === this.worn.length && ids.every((id, i) => id === this.worn[i]))
    )
      return;
    const clean = cleanKeepsakes(ids);
    if (clean.length === this.worn.length && clean.every((id, i) => id === this.worn[i])) return;
    this.decorations?.dispose();
    this.worn = clean;
    this.decorations = clean.length ? createKeepsakeModels(clean) : undefined;
    this.person.skeleton.show('scarf', !wearsScarf(clean));
    this.attachKeepsakes();
  }

  private attachKeepsakes() {
    if (!this.decorations) return;
    this.frames.attach(this.decorations, {
      standing: this.standing,
      pillion: this.rearPassenger,
      driving: this.tandemFront,
      hairId: this.currentLook.hairId,
    });
  }

  constructor(
    palette?: RiderPalette,
    look: CharacterLook = DEFAULT_CHARACTER_LOOK,
    options: RiderOptions = {},
  ) {
    this.options = options;
    this.palette = palette;
    const { fineness = PLAYER_FINENESS, bike = true, bikeKind = 'wave' } = options;
    this.bikeKind = bikeKind;
    if (bike) this.bike = this.buildBike();
    this.person = new Person({ fineness, bag: palette?.yellow });
    this.frames = new KeepsakeFrames(this.person, this.bike?.group);
    this.group.add(this.lean, this.riderRoot);
    // A crash spins the rider about the middle of the body, not about the wheels.
    this.riderRoot.add(this.tumble);
    this.tumble.position.y = 1.3;
    const mount = new Group();
    mount.position.y = -1.3;
    this.tumble.add(mount);
    mount.add(this.person.group);
    this.setLook(look);
  }

  private buildBike(): BikeModel {
    const { fineness = PLAYER_FINENESS } = this.options;
    const main = this.palette?.coral;
    const bike = new BikeModel({
      kind: this.bikeKind,
      fineness,
      ...(main && { main, dark: `#${new Color(main).multiplyScalar(0.62).getHexString()}` }),
    });
    this.lean.add(bike.group);
    return bike;
  }

  get bikeId(): BikeKind {
    return this.bikeKind;
  }

  /** Another rental: only the bike is built anew, the person and the stickers stay. */
  setBike(kind: BikeKind) {
    if (kind === this.bikeKind || !this.bike) return;
    this.bikeKind = kind;
    const before = this.bike;
    this.bike = this.buildBike();
    this.frames.mount(this.bike.group);
    before.dispose();
  }

  get look(): CharacterLook {
    return { ...this.currentLook };
  }

  setLook(look: CharacterLook) {
    if (
      this.dressed &&
      (Object.keys(look) as (keyof CharacterLook)[]).every(
        (key) => this.currentLook[key] === look[key],
      )
    )
      return;
    // Only the person is dressed anew: the bike keeps its identity and GPU buffers.
    this.person.wear(look);
    this.dressed = true;
    this.currentLook = { ...look };
    this.person.setMounted(!this.standing);
    this.strikePose();
    this.attachKeepsakes();
  }

  setPose(poseId: string | null, stance: 'mounted' | 'standing' = 'mounted') {
    const standing = stance === 'standing';
    this.person.setMounted(!standing);
    if (this.poseId === poseId && this.standing === standing) return;
    this.poseId = poseId;
    this.standing = standing;
    this.person.group.position.set(standing ? STANDING_SIDE_M : 0, 0, 0);
    this.strikePose();
    this.attachKeepsakes();
  }

  /** A complete pose by itself: previews and photos do not always run the animation. */
  private strikePose(timeS = 0, wave = 0) {
    const { skeleton } = this.person;
    this.person.smile(this.standing && this.poseId !== null);
    this.posedWindy = this.windy;
    if (!this.standing) {
      const motion = { timeS, moving: this.windy, wave };
      if (this.rearPassenger) skeleton.rideBehind(BIKE_SEATS.pillion, motion);
      else skeleton.ride(BIKE_SEATS.rider, motion);
      return;
    }
    switch (this.poseId) {
      case 'dang-tay':
        return skeleton.openArms(timeS);
      case 'vay-tay':
        return skeleton.wave(timeS);
      case 'chu-v':
        return skeleton.victory(timeS);
      default:
        return skeleton.stand(timeS);
    }
  }

  private setPillionSeat(behind: boolean, driving: boolean) {
    if (this.rearPassenger === behind && this.tandemFront === driving) return;
    this.rearPassenger = behind;
    this.tandemFront = driving;
    // The bag would sit in the lap of the person behind, who carries one anyway.
    this.person.skeleton.show('bag', !driving);
    this.strikePose();
    this.attachKeepsakes();
  }

  /** Reuse the same person meshes across walking, riding and role changes. */
  setTravelPose(
    mode: TravelPose,
    self: CharacterLook,
    partner?: CharacterLook,
    selfKeepsakes: readonly string[] = this.ownerKeepsakes,
    partnerKeepsakes: readonly string[] = this.partnerKeepsakes,
  ) {
    if (
      ((this.travelPose === 'driver' && mode === 'passenger') ||
        (this.travelPose === 'passenger' && mode === 'driver')) &&
      swapStartedAt > this.seenSwap
    )
      this.swapAt = performance.now() / 1000;
    this.seenSwap = swapStartedAt;
    this.travelPose = mode;
    this.ownerKeepsakes = selfKeepsakes;
    this.partnerKeepsakes = partnerKeepsakes;
    const carried = mode === 'passenger' || mode === 'support-ride';
    const walking = mode === 'walking' || mode === 'waiting-support';
    this.setLook(mode === 'support-ride' ? TAXI_LOOK : carried ? (partner ?? self) : self);
    this.applyKeepsakes(
      mode === 'support-ride' ? EMPTY_KEEPSAKES : carried ? partnerKeepsakes : selfKeepsakes,
    );
    this.lean.visible = !walking;
    if (walking) {
      this.setPose(mode === 'waiting-support' ? 'vay-tay' : null, 'standing');
      this.person.group.position.x = 0;
    }
    const rearLook = carried ? self : mode === 'driver' ? partner : undefined;
    this.setPillionSeat(this.rearPassenger, Boolean(rearLook));
    if (rearLook) {
      if (!this.pillion) {
        this.pillion = new RiderModel(undefined, rearLook, { ...this.options, bike: false });
        this.riderRoot.add(this.pillion.group);
      }
      this.pillion.setPillionSeat(true, false);
      this.pillion.setLook(rearLook);
      this.pillion.applyKeepsakes(carried ? selfKeepsakes : partnerKeepsakes);
      this.pillion.group.visible = true;
    } else if (this.pillion) this.pillion.group.visible = false;
  }

  /** Lifts the left hand off the bars for a moment; the right one keeps the throttle. */
  wave(timeS: number) {
    this.wavedAt = timeS;
  }

  private animateWave(timeS: number) {
    const elapsed = timeS - this.wavedAt;
    if (elapsed > WAVE_S + 1 && !this.waving) return;
    const lift = smooth(0, 1, Math.min(elapsed / 0.25, (WAVE_S - elapsed) / 0.3));
    this.waving = lift > 0;
    // The local player sits behind while somebody else drives.
    const behind = this.travelPose === 'passenger' || this.travelPose === 'support-ride';
    const hand = behind ? this.pillion : this;
    if (hand && !hand.standing) hand.strikePose(elapsed, lift);
  }

  animateTravel(speedMps: number, timeS: number) {
    const dtS = clamp(timeS - (this.animatedAt ?? timeS), 0, 0.1);
    this.animatedAt = timeS;
    this.bike?.roll(speedMps * dtS);
    const windy = clamp(Math.abs(speedMps) / WINDY_MPS);
    this.windy += (windy - this.windy) * (1 - Math.exp(-dtS * 3));
    for (const rider of [this, this.pillion]) {
      if (!rider) continue;
      rider.windy = this.windy;
      rider.person.animate(timeS, this.windy);
      rider.decorations?.animate(timeS, speedMps);
      // Bending into the wind moves the arms, so it is only worked out again after a real change.
      if (!rider.standing && Math.abs(rider.windy - rider.posedWindy) > 0.04) rider.strikePose();
    }
    this.animateWave(timeS);
    if (this.animateSwap(timeS)) return;
    if (!this.standing) return;
    if (this.travelPose === 'walking') {
      const amount = clamp(Math.abs(speedMps) / 1.4);
      if (amount > 0.05) this.person.skeleton.walk(timeS * 7, amount);
      else this.person.skeleton.stand(timeS);
    } else this.strikePose(timeS);
  }

  /** The two change seats on foot. The meshes already wear their destination looks. */
  private animateSwap(timeS: number): boolean {
    const elapsed = timeS - this.swapAt;
    const { pillion } = this;
    if (
      elapsed < 3 &&
      pillion &&
      (this.travelPose === 'driver' || this.travelPose === 'passenger')
    ) {
      const progress = Math.max(0, elapsed / 3);
      const ground = Math.min(1, progress * 5, (1 - progress) * 5);
      const crossing = smooth(0.2, 0.8, progress);
      const stance = ground > 0.2 ? 'standing' : 'mounted';
      for (const [rider, side, seat, start] of [
        [this, -1, BIKE_SEATS.rider.seat.z, SEAT_GAP_M],
        [pillion, 1, BIKE_SEATS.pillion.seat.z, -SEAT_GAP_M],
      ] as const) {
        rider.setPose(null, stance);
        // Standing figures have their feet at the origin, seated ones already sit on their seat.
        rider.person.group.position.set(
          side * STANDING_SIDE_M * ground,
          0,
          start * (1 - crossing) + (rider.standing ? seat : 0),
        );
        if (rider.standing) rider.person.skeleton.walk(elapsed * 10, 0.6 * ground);
      }
      return true;
    }
    if (!Number.isFinite(this.swapAt)) return false;
    this.swapAt = -Infinity;
    for (const rider of [this, pillion]) {
      rider?.setPose(null);
      rider?.person.group.position.set(0, 0, 0);
    }
    return false;
  }

  get poseOffset() {
    return this.person.group.position;
  }

  update(state: RideState, point: RouteSample, grade: number) {
    const sin = Math.sin(point.headingRad);
    const cos = Math.cos(point.headingRad);
    this.group.position.set(
      point.x + cos * state.lateralM,
      point.elevM + 0.15,
      -point.y + sin * state.lateralM,
    );
    // Local forward is -Z: clockwise heading and right lean are negative Y/Z rotations.
    // Yaw then pitch keeps the lean pivot on the road, including on slopes.
    this.group.rotation.set(this.standing ? 0 : Math.atan(grade), -point.headingRad, 0, 'YXZ');
    this.lean.rotation.z = this.standing ? 0 : -state.leanRad;
    this.riderRoot.rotation.z = this.lean.rotation.z;
    this.bike?.steer(clamp(this.lean.rotation.z * 0.3, -0.1, 0.1));
  }

  applyCrash(pose: CrashPose) {
    // World also supplies the completed crash frame while posing for photos.
    if (!pose.done) this.setPose(null, 'mounted');
    this.lean.rotation.z += pose.bikeRollRad;
    this.lean.position.set(pose.bikeSlideM, Math.abs(Math.sin(pose.bikeRollRad)) * 0.3, 0);
    this.riderRoot.position.set(
      pose.riderOffset.right,
      pose.riderOffset.up,
      -pose.riderOffset.forward,
    );
    this.tumble.rotation.z = -pose.riderSpinRad;
  }

  dispose() {
    this.decorations?.dispose();
    this.pillion?.dispose();
    this.person.dispose();
    this.bike?.dispose();
    this.group.clear();
    this.lean.clear();
  }
}
