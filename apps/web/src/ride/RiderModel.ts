import {
  attachKeepsakes,
  cleanKeepsakes,
  createKeepsakeModels,
  EMPTY_KEEPSAKES,
} from './keepsake-models';
import { DEFAULT_CHARACTER_LOOK, characterColorHex, type CharacterLook } from '@phuot/shared';
import { createRiderHead } from './rider-look';
import type { CrashPose } from './crash-animation';
import type { RideState, RouteSample } from '@phuot/shared';
import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { ToonMaterial } from '../look/toon';

export interface RiderPalette {
  coral: string;
  teal: string;
  yellow: string;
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

export class RiderModel {
  private swapAt = -Infinity;
  private seenSwap = swapStartedAt;
  private pillion?: RiderModel;
  travelPose: TravelPose = 'solo';
  private walkPhase = 0;

  readonly group = new Group();
  private lean = new Group();
  private body = new Group();
  private riderRoot = new Group();
  private tumble = new Group();
  private arms = [new Group(), new Group()];
  private legs = [new Group(), new Group()];
  private parent = this.lean;
  private fingers = new Group();
  private standingArms = [new Group(), new Group()];
  private elbows = [new Group(), new Group()];
  standing = false;
  private poseId: string | null = null;
  private geometries = new Set<BufferGeometry>();
  private materials = new Set<MeshLambertMaterial>();

  private appearance!: ReturnType<typeof createRiderHead>;
  private currentLook = DEFAULT_CHARACTER_LOOK;
  private personGeometries = new Set<BufferGeometry>();
  private personMaterials = new Set<MeshLambertMaterial>();

  private palette?: RiderPalette;
  private worn: readonly string[] = EMPTY_KEEPSAKES;
  private ownerKeepsakes: readonly string[] = EMPTY_KEEPSAKES;
  private partnerKeepsakes: readonly string[] = EMPTY_KEEPSAKES;
  private decorations?: ReturnType<typeof createKeepsakeModels>;
  private wavedAt = -Infinity;
  private rearPassenger = false;
  private tandemFront = false;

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
    this.attachKeepsakes();
  }

  private attachKeepsakes() {
    if (!this.decorations) return;
    attachKeepsakes(
      this.decorations,
      this.body,
      this.rearPassenger ? undefined : this.lean,
      this.standing || this.rearPassenger ? this.elbows[1]! : this.arms[1]!,
      this.standing,
      this.standing || this.rearPassenger,
      this.tandemFront,
      this.currentLook.hairId,
    );
  }

  constructor(palette?: RiderPalette, look: CharacterLook = DEFAULT_CHARACTER_LOOK) {
    this.palette = palette;
    this.group.add(this.lean);
    const coral = this.material(palette?.coral ?? '#ff795e');
    const yellow = this.material(palette?.yellow ?? '#ffe078');
    const dark = this.material('#303a50');
    const metal = this.material('#b9d4df');
    const cream = this.material('#fff7df');
    const box = new BoxGeometry(1, 1, 1);
    const ball = new SphereGeometry(1, 16, 12);
    const tire = new TorusGeometry(0.27, 0.09, 8, 20);
    const hub = new CylinderGeometry(0.19, 0.19, 0.15, 16);
    for (const z of [-0.67, 0.67]) {
      this.part(tire, dark, 0, 0.36, z).rotation.y = Math.PI / 2;
      this.part(hub, metal, 0, 0.36, z).rotation.z = Math.PI / 2;
    }
    this.part(box, coral, 0, 0.7, 0, 0.48, 0.45, 1.22);
    this.part(ball, coral, 0, 0.91, -0.34, 0.3, 0.29, 0.42);
    this.part(box, dark, 0, 0.97, 0.3, 0.48, 0.12, 0.73);
    this.part(box, metal, 0, 0.63, -0.68, 0.16, 0.62, 0.14).rotation.x = -0.2;
    this.part(box, metal, 0, 1.09, -0.7, 0.12, 0.55, 0.12).rotation.x = -0.2;
    this.part(box, dark, 0, 1.32, -0.77, 0.95, 0.09, 0.11);
    this.part(ball, cream, 0, 1.03, -0.84, 0.2, 0.18, 0.1);
    this.part(box, yellow, 0, 0.84, 0.69, 0.28, 0.15, 0.08);
    this.group.add(this.riderRoot);
    this.riderRoot.add(this.tumble);
    this.tumble.position.y = 1.3;
    const mount = new Group();
    mount.position.y = -1.3;
    this.tumble.add(mount);
    mount.add(this.body);
    this.setLook(look);
  }

  get look(): CharacterLook {
    return { ...this.currentLook };
  }

  setLook(look: CharacterLook) {
    if (
      this.appearance &&
      (Object.keys(look) as (keyof CharacterLook)[]).every(
        (key) => this.currentLook[key] === look[key],
      )
    )
      return;
    const appearance = createRiderHead(look);
    // Rebuild only owned person resources: the bike keeps its identity and GPU buffers.
    this.appearance?.dispose();
    for (const g of this.personGeometries) {
      g.dispose();
      this.geometries.delete(g);
    }
    for (const m of this.personMaterials) {
      m.dispose();
      this.materials.delete(m);
    }
    this.body.clear();
    this.arms = [new Group(), new Group()];
    this.legs = [new Group(), new Group()];
    this.standingArms = [new Group(), new Group()];
    this.elbows = [new Group(), new Group()];
    this.fingers = new Group();
    const bikeGeometries = new Set(this.geometries);
    const bikeMaterials = new Set(this.materials);
    const teal = this.material(characterColorHex(look.shirtColor));
    const pants = this.material(characterColorHex(look.pantsColor));
    const yellow = this.material(this.palette?.yellow ?? '#ffe078');
    const skin = this.material('#ffd4ac');
    const cream = this.material('#fff7df');
    const box = new BoxGeometry();
    const ball = new SphereGeometry(1, 16, 12);
    this.parent = this.body;
    // Oversized helmet and a contrasting backpack keep the rider readable from behind.
    this.part(ball, teal, 0, 1.38, 0.14, 0.31, 0.45, 0.25);
    this.part(box, yellow, 0, 1.39, 0.39, 0.4, 0.48, 0.22);
    this.appearance = appearance;
    this.appearance.group.position.set(0, 1.99, 0.04);
    this.body.add(this.appearance.group);
    for (const [index, side] of [-1, 1].entries()) {
      const leg = this.legs[index]!;
      const arm = this.arms[index]!;
      this.body.add(leg, arm);
      leg.position.set(side * 0.3, 1.12, 0.17);
      arm.position.set(side * 0.32, 1.55, 0.02);
      this.parent = leg;
      this.part(box, pants, 0, -0.2, 0, 0.19, 0.43, 0.24).rotation.x = -0.25;
      this.part(box, cream, side * 0.02, -0.42, -0.14, 0.22, 0.14, 0.38);
      this.parent = arm;
      this.part(box, teal, 0, -0.15, -0.29, 0.17, 0.18, 0.72).rotation.x = -0.25;
      this.part(ball, skin, side * 0.07, -0.23, -0.69, 0.12, 0.12, 0.12);
    }
    for (const [index, side] of [-1, 1].entries()) {
      const arm = this.standingArms[index]!;
      const elbow = this.elbows[index]!;
      this.body.add(arm);
      arm.position.set(side * 0.32, 1.55, 0.02);
      this.parent = arm;
      this.part(box, teal, 0, -0.25, 0, 0.18, 0.5, 0.18);
      arm.add(elbow);
      elbow.position.y = -0.5;
      this.parent = elbow;
      this.part(box, teal, 0, -0.2, 0, 0.16, 0.4, 0.16);
      this.part(ball, skin, 0, -0.48, 0, 0.12, 0.12, 0.12);
      arm.visible = false;
    }
    this.elbows[1]!.add(this.fingers);
    this.fingers.position.set(0, -0.48, 0);
    this.parent = this.fingers;
    for (const side of [-1, 1]) {
      this.part(box, skin, side * 0.065, 0.16, 0, 0.045, 0.23, 0.05).rotation.z = side * -0.25;
    }
    this.fingers.visible = false;
    this.body.scale.x = look.gender === 'female' ? 0.88 : 1;
    this.personGeometries = new Set([...this.geometries].filter((g) => !bikeGeometries.has(g)));
    this.personMaterials = new Set([...this.materials].filter((m) => !bikeMaterials.has(m)));
    this.currentLook = { ...look };
    const pose = this.poseId;
    const stance = this.standing ? 'standing' : 'mounted';
    this.poseId = '__rebuild';
    this.setPose(pose, stance);
    this.attachKeepsakes();
  }

  private material(color: string) {
    const material = new ToonMaterial({ color });
    this.materials.add(material);
    return material;
  }

  private part(
    geometry: BufferGeometry,
    material: MeshLambertMaterial,
    x: number,
    y: number,
    z: number,
    sx = 1,
    sy = 1,
    sz = 1,
  ) {
    this.geometries.add(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    this.parent.add(mesh);
    return mesh;
  }

  setPose(poseId: string | null, stance: 'mounted' | 'standing' = 'mounted') {
    const standing = stance === 'standing';
    this.appearance.setMounted(!standing);
    if (this.poseId === poseId && this.standing === standing) return;
    this.poseId = poseId;
    this.standing = standing;
    this.attachKeepsakes();
    this.fingers.visible = standing && poseId === 'chu-v';
    this.body.position.set(standing ? 0.9 : 0, standing ? -0.15 : 0, 0);
    for (const [index, side] of [-1, 1].entries()) {
      this.legs[index]!.rotation.x = 0;
      this.arms[index]!.visible = !standing;
      const arm = this.standingArms[index]!;
      const elbow = this.elbows[index]!;
      arm.visible = standing;
      arm.rotation.set(0, 0, 0);
      elbow.rotation.set(0, 0, 0);
      elbow.scale.set(1, index === 1 && poseId === 'vay-tay' ? 1.3 : 1, 1);
      this.legs[index]!.scale.set(1, standing ? 1.12 / 0.49 : 1, 1);
      if (poseId === 'dang-tay') arm.rotation.z = (side * Math.PI) / 2;
      if (index === 1 && poseId === 'vay-tay') arm.rotation.z = 2.65;
      if (index === 1 && poseId === 'chu-v') {
        arm.rotation.z = 1.9;
        elbow.rotation.z = 1.5;
        // Keep both fingers upright beside the face despite the bent elbow.
        this.fingers.rotation.z = -3.4;
      }
    }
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
      this.body.position.x = 0;
    }
    const rearLook = carried ? self : mode === 'driver' ? partner : undefined;
    if (this.tandemFront !== Boolean(rearLook)) {
      this.tandemFront = Boolean(rearLook);
      this.attachKeepsakes();
    }
    if (rearLook) {
      if (!this.pillion) {
        this.pillion = new RiderModel(undefined, rearLook);
        this.pillion.lean.visible = false;
        this.riderRoot.add(this.pillion.group);
      }
      this.pillion.rearPassenger = true;
      this.pillion.setLook(rearLook);
      this.pillion.applyKeepsakes(carried ? selfKeepsakes : partnerKeepsakes);
      this.pillion.group.visible = true;
      // Move the front rider towards the bars and leave a full chibi seat behind.
      this.body.position.z = -0.22;
      this.pillion.group.position.set(0, 0.08, 0.62);
      for (let i = 0; i < 2; i++) {
        this.pillion.arms[i]!.visible = false;
        const arm = this.pillion.standingArms[i]!;
        arm.visible = true;
        arm.rotation.x = 0.35;
        this.pillion.elbows[i]!.rotation.x = 1.1;
      }
    } else {
      if (this.pillion) this.pillion.group.visible = false;
      this.body.position.z = 0;
    }
  }

  /** Lifts the left hand off the bars for a moment; the right one keeps the throttle. */
  wave(timeS: number) {
    this.wavedAt = timeS;
  }

  private animateWave(timeS: number) {
    const elapsed = timeS - this.wavedAt;
    if (elapsed > WAVE_S + 1) return;
    const up = Math.max(0, Math.min(1, elapsed / 0.25, (WAVE_S - elapsed) / 0.3));
    const lift = up * up * (3 - 2 * up);
    const swing = Math.sin(elapsed * 10) * 0.22;
    if (this.travelPose === 'passenger' || this.travelPose === 'support-ride') {
      // The local player sits behind, with arms that hang from the shoulder.
      const arm = this.pillion?.standingArms[0];
      if (arm) arm.rotation.z = lift * (-2.5 + swing);
    } else {
      this.arms[0]!.rotation.set(lift * 1.75, lift * (0.35 + swing), 0);
    }
  }

  animateTravel(speedMps: number, timeS: number) {
    this.animateWave(timeS);
    this.decorations?.animate(timeS, speedMps);
    this.pillion?.decorations?.animate(timeS, speedMps);
    const elapsed = timeS - this.swapAt;
    if (
      elapsed < 3 &&
      this.pillion &&
      (this.travelPose === 'driver' || this.travelPose === 'passenger')
    ) {
      // The meshes now carry their destination looks: start each at the opposite seat.
      const progress = Math.max(0, elapsed / 3);
      const ground = Math.min(1, progress * 5, (1 - progress) * 5);
      const crossing = Math.max(0, Math.min(1, (progress - 0.2) / 0.6));
      this.setPose(null, ground > 0.2 ? 'standing' : 'mounted');
      this.pillion.setPose(null, ground > 0.2 ? 'standing' : 'mounted');
      this.body.position.set(-0.95 * ground, -0.15 * ground, 0.7 - 0.92 * crossing);
      this.pillion.body.position.set(0.95 * ground, -0.23 * ground, -0.92 + 0.92 * crossing);
      for (const person of [this, this.pillion]) {
        for (let i = 0; i < 2; i++) {
          const swing = Math.sin(elapsed * 10 + i * Math.PI) * 0.3 * ground;
          person.legs[i]!.rotation.x = swing;
          person.standingArms[i]!.rotation.x = -swing;
        }
      }
      return;
    }
    if (Number.isFinite(this.swapAt)) {
      this.swapAt = -Infinity;
      this.setPose(null);
      this.body.position.set(0, 0, -0.22);
      this.pillion?.setPose(null);
      this.pillion?.body.position.set(0, 0, 0);
    }
    if (this.travelPose !== 'walking' && this.travelPose !== 'waiting-support') return;
    const moving = this.travelPose === 'walking' ? Math.min(Math.abs(speedMps), 2) : 0;
    this.walkPhase = timeS * 7;
    this.body.position.y = -0.15 + Math.abs(Math.sin(this.walkPhase)) * moving * 0.035;
    for (let i = 0; i < 2; i++) {
      const swing = Math.sin(this.walkPhase + i * Math.PI) * moving * 0.24;
      this.legs[i]!.rotation.x = swing;
      if (this.travelPose === 'walking') this.standingArms[i]!.rotation.x = -swing;
    }
    if (this.travelPose === 'waiting-support')
      this.standingArms[1]!.rotation.z = 2.65 + Math.sin(timeS * 3) * 0.12;
  }

  get poseOffset() {
    return this.body.position;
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
    this.appearance.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.geometries.clear();
    this.materials.clear();
    this.group.clear();
    this.lean.clear();
  }
}
