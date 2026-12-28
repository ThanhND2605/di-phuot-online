import { Bone, Euler, Matrix4, Quaternion, Skeleton as BoneSet, Vector3 } from 'three';
import { clamp, vec } from '../look/shapes';

/** One skeleton for everybody seen up close. Standing height is about 2.5 m with chibi heads. */
export const BONE = {
  hips: 0,
  chest: 1,
  head: 2,
  armL: 3,
  foreL: 4,
  handL: 5,
  armR: 6,
  foreR: 7,
  handR: 8,
  thighL: 9,
  shinL: 10,
  footL: 11,
  thighR: 12,
  shinR: 13,
  footR: 14,
  // Parts that come and go are shrunk to a point instead of rebuilding the figure.
  eyes: 15,
  calm: 16,
  smile: 17,
  bag: 18,
  scarf: 19,
  fingers: 20,
} as const;
export type BoneName = keyof typeof BONE;

export const HEIGHT = {
  hips: 0.96,
  chest: 1.0,
  neck: 1.7,
  head: 2.09,
  shoulder: 1.545,
  elbow: 1.265,
  wrist: 1.005,
  knee: 0.58,
  ankle: 0.2,
} as const;
export const SHOULDER_M = 0.262;
export const HIP_M = 0.138;
/** Middle of the skull while standing. */
export const HEAD_CENTER = vec(0, HEIGHT.head, -0.02);
export const EYE_LINE_M = -0.075;
const UPPER_ARM_M = HEIGHT.shoulder - HEIGHT.elbow;
const FOREARM_M = HEIGHT.elbow - HEIGHT.wrist;
const THIGH_M = HEIGHT.hips - HEIGHT.knee;
const SHIN_M = HEIGHT.knee - HEIGHT.ankle;

export const SIDES = [-1, 1] as const;
export type SideIndex = 0 | 1;
export const armOf = (i: number): number => BONE.armL + i * 3;
export const thighOf = (i: number): number => BONE.thighL + i * 3;

const REST: readonly (readonly [parent: number | null, at: Vector3])[] = [
  [null, vec(0, HEIGHT.hips, 0)],
  [BONE.hips, vec(0, HEIGHT.chest, 0)],
  [BONE.chest, vec(0, HEIGHT.neck, 0)],
  ...SIDES.flatMap((side, i): [number, Vector3][] => [
    [BONE.chest, vec(side * SHOULDER_M, HEIGHT.shoulder, 0)],
    [armOf(i), vec(side * SHOULDER_M, HEIGHT.elbow, 0)],
    [armOf(i) + 1, vec(side * SHOULDER_M, HEIGHT.wrist, 0)],
  ]),
  ...SIDES.flatMap((side, i): [number, Vector3][] => [
    [BONE.hips, vec(side * HIP_M, HEIGHT.hips, 0)],
    [thighOf(i), vec(side * HIP_M, HEIGHT.knee, 0)],
    [thighOf(i) + 1, vec(side * HIP_M, HEIGHT.ankle, 0)],
  ]),
  [BONE.head, vec(0, HEIGHT.head + EYE_LINE_M, -0.3)],
  [BONE.head, vec(0, HEIGHT.head - 0.2, -0.3)],
  [BONE.head, vec(0, HEIGHT.head - 0.1, -0.3)],
  [BONE.chest, vec(0, 1.35, 0.3)],
  [BONE.chest, vec(0, 1.7, 0.05)],
  [BONE.handR, vec(SHOULDER_M, 0.92, 0)],
];

export interface RidePoints {
  /** Where the hips rest. */
  seat: Vector3;
  grips: readonly [Vector3, Vector3];
  pegs: readonly [Vector3, Vector3];
}

const DOWN = vec(0, -1, 0);
const euler = (x: number, y: number, z: number): Quaternion =>
  new Quaternion().setFromEuler(new Euler(x, y, z));

export class Skeleton {
  readonly bones: Bone[];
  readonly rig: BoneSet;

  constructor() {
    this.bones = REST.map(() => new Bone());
    for (const [i, [parent, at]] of REST.entries()) {
      const bone = this.bones[i]!;
      if (parent === null) bone.position.copy(at);
      else {
        bone.position.copy(at).sub(REST[parent]![1]);
        this.bones[parent]!.add(bone);
      }
    }
    // Taken from the resting places, because the parts hidden below must not shrink the inverses.
    this.rig = new BoneSet(
      this.bones,
      REST.map(([, at]) => new Matrix4().makeTranslation(-at.x, -at.y, -at.z)),
    );
    this.show('smile', false);
    this.show('fingers', false);
  }
  dispose(): void {
    this.rig.dispose();
  }

  get root(): Bone {
    return this.bones[BONE.hips]!;
  }
  bone(name: BoneName): Bone {
    return this.bones[BONE[name]]!;
  }
  /** Zero would make the matrix impossible to invert, so a hidden part stays as a speck. */
  show(name: BoneName, visible: boolean): void {
    this.bone(name).scale.setScalar(visible ? 1 : 1e-4);
  }

  rest(): void {
    for (let i = 0; i <= BONE.footR; i++) this.bones[i]!.quaternion.identity();
    this.root.position.set(0, HEIGHT.hips, 0);
    this.show('fingers', false);
  }
  turn(bone: number, x: number, y = 0, z = 0): void {
    this.bones[bone]!.quaternion.copy(euler(x, y, z));
  }

  private worldTurn(index: number): Quaternion {
    const turn = new Quaternion();
    for (let i: number | null = index; i !== null; i = REST[i]![0])
      turn.premultiply(this.bones[i]!.quaternion);
    return turn;
  }
  private worldPlace(index: number): Vector3 {
    const at = this.bones[index]!.position.clone();
    for (let i = REST[index]![0]; i !== null; i = REST[i]![0])
      at.applyQuaternion(this.bones[i]!.quaternion).add(this.bones[i]!.position);
    return at;
  }

  /** Two-bone reach: the elbow or knee bends towards `pole`, the end keeps the turn `end`. */
  private reach(
    upper: number,
    target: Vector3,
    pole: Vector3,
    [upperM, lowerM]: readonly [number, number],
    end: Quaternion,
  ): void {
    const from = this.worldPlace(upper);
    const along = target.clone().sub(from);
    const length = clamp(along.length(), 0.12, (upperM + lowerM) * 0.999);
    along.normalize();
    const cos = clamp((upperM ** 2 + length ** 2 - lowerM ** 2) / (2 * upperM * length), -1, 1);
    const bend = pole.clone().addScaledVector(along, -pole.dot(along)).normalize();
    const first = along
      .clone()
      .multiplyScalar(cos)
      .addScaledVector(bend, Math.sqrt(1 - cos * cos));
    const second = along.clone().multiplyScalar(length).addScaledVector(first, -upperM).normalize();
    const turnA = new Quaternion().setFromUnitVectors(DOWN, first);
    const turnB = new Quaternion().setFromUnitVectors(first, second).multiply(turnA);
    const parent = this.worldTurn(REST[upper]![0]!);
    this.bones[upper]!.quaternion.copy(parent.invert()).multiply(turnA);
    this.bones[upper + 1]!.quaternion.copy(turnA.clone().invert()).multiply(turnB);
    this.bones[upper + 2]!.quaternion.copy(turnB.clone().invert()).multiply(end);
  }
  private reachHand(i: number, target: Vector3, pole: Vector3, end: Quaternion): void {
    this.reach(armOf(i), target, pole, [UPPER_ARM_M, FOREARM_M], end);
  }
  private reachFoot(i: number, target: Vector3, pole: Vector3, end: Quaternion): void {
    this.reach(thighOf(i), target, pole, [THIGH_M, SHIN_M], end);
  }

  /** Riding: hands on the grips, feet on the pegs. `wave` 0–1 lifts the left hand. */
  ride(
    points: RidePoints,
    { timeS = 0, moving = 0, glance = 0, wave = 0 }: RideMotionPose = {},
  ): void {
    this.rest();
    this.root.position.copy(points.seat);
    this.root.position.y += 0.07 + Math.sin(timeS * 9) * 0.004 * moving;
    this.turn(BONE.hips, -0.06);
    this.turn(BONE.chest, -0.17 - 0.05 * moving);
    this.turn(BONE.head, 0.2 + 0.05 * moving, glance);
    for (const [i, side] of SIDES.entries()) {
      const grip = points.grips[i as SideIndex].clone().add(vec(0, 0.052, 0.03));
      this.reachHand(i, grip, vec(side * 0.75, -0.8, 0.35), euler(1.15, 0, side * 0.12));
      const peg = points.pegs[i as SideIndex];
      const foot = vec(side * 0.262, peg.y + 0.022 + HEIGHT.ankle, peg.z + 0.075);
      this.reachFoot(i, foot, vec(side * 0.42, 0.35, -1), euler(0, -side * 0.12, 0));
    }
    if (wave <= 0) return;
    const swing = Math.sin(timeS * 9);
    this.blend(BONE.armL, euler(0.1, 0, -2.45 + swing * 0.12), wave);
    this.blend(BONE.foreL, euler(0, 0, -0.35 + swing * 0.3), wave);
  }
  private blend(bone: number, turn: Quaternion, share: number): void {
    this.bones[bone]!.quaternion.slerp(turn, share);
  }

  /** Behind the driver, hands on the driver's shoulders. */
  rideBehind(points: RidePoints, { timeS = 0, moving = 0, wave = 0 }: RideMotionPose = {}): void {
    this.rest();
    this.root.position.copy(points.seat);
    this.root.position.y += 0.07 + Math.sin(timeS * 9) * 0.004 * moving;
    this.turn(BONE.chest, 0.05);
    this.turn(BONE.head, -0.02, 0.12);
    for (const [i, side] of SIDES.entries()) {
      const hold = points.grips[i as SideIndex];
      this.reachHand(i, hold, vec(side, -0.5, 0), euler(1.2, 0, 0));
      const peg = points.pegs[i as SideIndex];
      const foot = vec(side * 0.3, peg.y + 0.022 + HEIGHT.ankle, peg.z + 0.05);
      this.reachFoot(i, foot, vec(side * 0.6, 0.3, -1), euler(0, -side * 0.2, 0));
    }
    if (wave <= 0) return;
    this.blend(BONE.armL, euler(0.1, 0, -2.5 + Math.sin(timeS * 9) * 0.2), wave);
    this.blend(BONE.foreL, euler(0, 0, -0.3), wave);
  }

  stand(timeS = 0): void {
    this.rest();
    const breath = Math.sin(timeS * 2) * 0.008;
    this.turn(BONE.chest, 0.02 + breath * 0.5);
    this.turn(BONE.head, 0, Math.sin(timeS * 0.7) * 0.12);
    for (const [i, side] of SIDES.entries()) {
      this.turn(armOf(i), 0.03, 0, side * (0.3 + breath));
      this.turn(armOf(i) + 1, 0.22, 0, -side * 0.12);
      this.turn(thighOf(i), 0, 0, side * 0.06);
      this.turn(thighOf(i) + 2, 0, -side * 0.22, -side * 0.06);
    }
  }
  /** Raised right hand; `timeS` swings it. */
  wave(timeS = 0): void {
    this.stand(timeS);
    this.turn(BONE.armR, 0, 0, 2.5 + Math.sin(timeS * 8) * 0.08);
    this.turn(BONE.foreR, 0, 0, 0.25 + Math.sin(timeS * 8) * 0.32);
    this.turn(BONE.head, 0, 0, -0.08);
  }
  openArms(timeS = 0): void {
    this.stand(timeS);
    for (const [i, side] of SIDES.entries()) {
      this.turn(armOf(i), 0, 0, side * (1.72 + Math.sin(timeS * 2.2) * 0.05));
      this.turn(armOf(i) + 1, 0, 0, side * 0.18);
    }
    this.turn(BONE.head, 0.12);
  }
  victory(timeS = 0): void {
    this.stand(timeS);
    this.turn(BONE.armR, 0.25, 0, 1.2);
    this.turn(BONE.foreR, 0.1, 0, 1.75);
    this.turn(BONE.handR, 0, 0, 0.1);
    this.turn(BONE.head, 0, 0, -0.1);
    this.show('fingers', true);
  }
  /** `phase` in radians of the stride, `amount` 0 stands still and 1 walks briskly. */
  walk(phase: number, amount = 1): void {
    this.stand(0);
    this.root.position.y = HEIGHT.hips + (Math.abs(Math.sin(phase)) * 0.035 - 0.012) * amount;
    this.turn(BONE.head, 0);
    for (const [i, side] of SIDES.entries()) {
      const swing = Math.sin(phase + i * Math.PI) * amount;
      const lift = Math.max(0, -Math.cos(phase + i * Math.PI)) * amount;
      this.turn(thighOf(i), swing * 0.55, 0, side * 0.03);
      this.turn(thighOf(i) + 1, -lift * 0.75 - 0.06);
      this.turn(thighOf(i) + 2, -swing * 0.2);
      this.turn(armOf(i), -swing * 0.5, 0, side * 0.24);
      this.turn(armOf(i) + 1, 0.35);
    }
    this.turn(BONE.chest, -0.04 * amount, Math.sin(phase) * 0.06 * amount);
  }

  /** Arms towards two places in standing coordinates, elbows hanging. */
  holdOut(hands: readonly [Vector3, Vector3], turn = 1.2): void {
    for (const [i, side] of SIDES.entries())
      this.reachHand(i, hands[i as SideIndex], vec(side * 0.7, -1, 0.3), euler(turn, 0, 0));
  }
  holdUp(hand: Vector3): void {
    this.reachHand(1, hand, vec(0.8, -1, 0.2), euler(1.4, 0, 0));
  }
  sitDown(timeS = 0): void {
    this.stand(timeS);
    this.root.position.y = 0.57;
    for (const [i, side] of SIDES.entries()) {
      this.turn(thighOf(i), Math.PI / 2, side * 0.08);
      this.turn(thighOf(i) + 1, -Math.PI / 2);
      this.turn(thighOf(i) + 2, 0, -side * 0.12);
      this.turn(armOf(i), 0.5, 0, side * 0.2);
      this.turn(armOf(i) + 1, 0.7, 0, -side * 0.3);
    }
  }
  kneel(timeS = 0): void {
    this.stand(timeS);
    this.root.position.y = 0.48;
    for (const [i, side] of SIDES.entries()) {
      this.turn(thighOf(i), 0.35, 0, side * 0.12);
      this.turn(thighOf(i) + 1, -1.92);
      this.turn(thighOf(i) + 2, -0.5);
      this.turn(armOf(i), 0.4, 0, side * 0.16);
      this.turn(armOf(i) + 1, 0.7, 0, -side * 0.3);
    }
  }
}

export interface RideMotionPose {
  timeS?: number;
  /** 0 parked, 1 at riding speed. */
  moving?: number;
  glance?: number;
  wave?: number;
}
