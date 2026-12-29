import type { ScenePerson } from '@phuot/shared';
import { Color, Matrix4, Quaternion, Vector3 } from 'three';
import type { BufferGeometry, Object3D } from 'three';
import { PAINT } from '../look/paint';
import { cylinder, ellipsoid, lathe, mix, place, tube, vec } from '../look/shapes';
import {
  arms,
  beret,
  coat,
  face,
  fringe,
  HEAD_PIVOT_M,
  headscarf,
  HIP_Y,
  hood,
  legs,
  longHair,
  onHead,
  seat,
  shell,
  shortHair,
  SHOULDER_Y,
  SITTER_SHOULDER_Y,
} from './crowd-people';
import { Figure } from './figure';
import type { FigureStyle } from './figure';
import { wrapRad } from './life-body';
import { JOINT, LifeBatch, restPose, TINT } from './life-rig';
import type { LifeMaterials } from './life-rig';

/**
 * People of a roadside scene: the passers-by of the crowd layer, dressed as the content says and
 * busy with their work. A full figure like the player costs five times as many triangles.
 */

const SILVER = '#e9e4da';
const accent: FigureStyle = { tint: TINT.accent };
/** Arm angles in which the things in the hands are modelled, and in which they are held. */
const OFFER_RAD = 1.25;
const GRILL_RAD = 0.95;
const KITE_RAD = 1.9;
const WAVE_RAD = 2.5;
const HARVEST_LEAN_RAD = 0.95;

const isSeated = ({ does }: ScenePerson): boolean => does === 'grill' || does === 'sit';

function hold(f: Figure, person: ScenePerson, shoulderY: number, reach: number): void {
  const { holds } = person;
  if (!holds) return;
  const right = holds === 'fan' || holds === 'sickle';
  const rad = holds === 'fan' ? GRILL_RAD : holds === 'sickle' ? 0 : OFFER_RAD;
  const x = right ? 0.28 : -0.28;
  f.on(right ? JOINT.armRight : JOINT.armLeft, [right ? 0.27 : -0.27, shoulderY, 0], rad);
  const armM = 0.5 * reach;
  const hand = vec(x, shoulderY - armM * Math.cos(rad), -armM * Math.sin(rad));
  const add = (geometry: BufferGeometry, paint: string, dx = 0, dy = 0, dz = 0) =>
    f.add(geometry.translate(hand.x + dx, hand.y + dy, hand.z + dz), paint);
  if (holds === 'fan') {
    add(cylinder(0.016, 0.016, 0.3, 5).rotateX(-0.9), PAINT.wood, 0, 0.04, -0.12);
    add(ellipsoid(0.19, 0.022, 0.21, 9, 4).rotateX(0.5), '#e9b765', 0, 0.12, -0.34);
  } else if (holds === 'sickle') {
    add(cylinder(0.024, 0.024, 0.22, 5), PAINT.wood, 0, -0.08, 0);
    const blade = Array.from({ length: 5 }, (_, i) => {
      const t = (i / 4) * Math.PI * 0.95;
      return vec(0, -0.2 - Math.sin(t) * 0.17, -0.2 + Math.cos(t) * 0.2);
    });
    add(tube(blade, [0.03, 0.028, 0.012], { segments: 5, steps: 5, capSteps: 1 }), PAINT.chrome);
  } else if (holds === 'corn') {
    add(ellipsoid(0.055, 0.15, 0.055, 7, 5), '#ffc53d', 0, 0.12, -0.03);
    add(cylinder(0.07, 0.03, 0.14, 6), '#7fae5c', 0, 0.02, -0.03);
  } else if (holds === 'cup' || holds === 'bowl') {
    const size = holds === 'cup' ? 1 : 1.75;
    add(
      shell(
        [
          [0, 0.01],
          [0.005, 0.05],
          [0.1, 0.075],
        ],
        8,
      ).scale(size, size, size),
      holds === 'cup' ? PAINT.cream : '#fff7e6',
      0.06,
      0.05,
      -0.06,
    );
    add(
      cylinder(0.06 * size, 0.05 * size, 0.012, 8),
      holds === 'cup' ? '#9d6436' : '#e9c98a',
      0.06,
      0.05 + 0.075 * size,
      -0.06,
    );
  } else if (holds === 'cake') {
    add(ellipsoid(0.17, 0.045, 0.17, 10, 4).rotateX(0.55), '#8d5a86', 0.06, 0.07, -0.1);
    add(ellipsoid(0.1, 0.02, 0.1, 8, 3).rotateX(0.55), '#c99ac4', 0.06, 0.105, -0.085);
  } else if (holds === 'flowers') {
    add(cylinder(0.1, 0.03, 0.34, 6), '#6fa35a', 0.06, 0.06, -0.05);
    for (const [i, paint] of [
      '#ff7fae',
      '#fff1f5',
      '#ffc53d',
      '#ff7fae',
      '#c77fe0',
      '#ffd8e6',
    ].entries()) {
      const turn = i * 2.4;
      const out = i === 0 ? 0 : 0.12;
      add(
        ellipsoid(0.095, 0.08, 0.095, 6, 4),
        paint,
        0.06 + Math.cos(turn) * out,
        0.3 - out * 0.35,
        -0.05 + Math.sin(turn) * out,
      );
    }
  } else {
    // A pinwheel turns with the joint that is the tail of an animal.
    add(cylinder(0.014, 0.014, 0.62, 5), PAINT.cream, 0, 0.26, -0.03);
    const hub = vec(hand.x, hand.y + 0.58, hand.z - 0.08);
    f.on(JOINT.tail, [hub.x, hub.y, hub.z]);
    for (const [i, paint] of ['#ff5d6c', '#ffd23f', '#3fb5e0', '#6cc06a'].entries())
      f.add(
        place(ellipsoid(0.075, 0.15, 0.022, 6, 4), { at: [0.05, 0.14, 0] })
          .rotateZ((i * Math.PI) / 2)
          .translate(hub.x, hub.y, hub.z),
        paint,
      );
  }
}

function head(f: Figure, person: ScenePerson): void {
  const seated = isSeated(person);
  const child = person.age === 'child';
  f.on(JOINT.head, seated ? [0, 0.99, 0.03] : [0, HEAD_PIVOT_M, 0]);
  const put = child ? onHead(1.72, 0, 1) : seated ? onHead(1.3, 0.03) : onHead(1.66);
  face(f, put);
  const paint = person.age === 'elder' ? SILVER : PAINT.hair;
  const kind = person.headwear?.kind;
  if (kind === 'headscarf') {
    f.add(put(hood({ a: 0.417, b: 0.407, c: 0.402, edge: fringe, rows: 2 })), paint);
    headscarf(f, put);
    return;
  }
  const edge = person.hair === 'long' ? longHair : shortHair;
  f.add(put(hood({ a: 0.443, b: 0.433, c: 0.427, edge })), paint);
  if (person.hair === 'bun')
    f.add(put(place(ellipsoid(0.15, 0.14, 0.14, 7, 4), { at: [0, 0.02, 0.47] })), paint);
  if (person.hair === 'twin-buns')
    for (const side of [-1, 1]) {
      f.add(
        put(place(ellipsoid(0.14, 0.135, 0.135, 7, 4), { at: [side * 0.3, 0.36, 0.05] })),
        paint,
      );
      f.add(
        put(
          place(ellipsoid(0.11, 0.05, 0.11, 6, 3), {
            at: [side * 0.24, 0.285, 0.045],
            turn: [0, 0, side * -0.7],
          }),
        ),
        '#ffffff',
        accent,
      );
    }
  if (kind === 'beret') beret(f, put, person.headwear!.paint);
  if (kind === 'cap') {
    f.add(put(hood({ a: 0.47, b: 0.46, c: 0.455, edge: () => 72, rows: 2 })), '#ffffff', accent);
    f.add(
      put(place(ellipsoid(0.25, 0.028, 0.16, 8, 3), { at: [0, 0.17, -0.4], turn: [0.16, 0, 0] })),
      '#c9c3d2',
      accent,
    );
  }
  if (kind === 'straw-hat')
    f.add(
      put(
        lathe(
          [
            [0.12, 0.6],
            [0.15, 0.615],
            [0.37, 0.34],
            [0.55, 0.02],
          ],
          { segments: 13, steps: 1 },
        ),
      ),
      // Riders tell the cone by its darker rim.
      (x, _y, z) => (Math.hypot(x, z) > 0.49 ? '#d9a95a' : person.headwear!.paint),
    );
}

export function scenePersonGeometry(person: ScenePerson): BufferGeometry {
  const f = new Figure();
  const seated = isSeated(person);
  const shoulderY = seated ? SITTER_SHOULDER_Y : SHOULDER_Y;
  const reach = seated ? 0.85 : 1;
  if (seated) seat(f, person.trousers);
  else legs(f, person.trousers);
  coat(f, seated ? 0.33 : 0.68, shoulderY);
  arms(f, shoulderY, reach);
  hold(f, person, shoulderY, reach);
  head(f, person);
  return f.finish();
}

const NECK_PER_S = 5;
/** The head is quicker than the feet. */
const TURN_PER_S = 3;
const GREET_PER_S = 3.5;
const MAX_NECK_RAD = 1;

const position = new Vector3();
const spin = new Quaternion();
const lean = new Quaternion();
const scale = new Vector3();
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const base = new Matrix4();
const hips = new Matrix4();

/** One person of a scene. Nothing here allocates while the game runs. */
export class SceneActor {
  private readonly person: ScenePerson;
  private readonly batch: LifeBatch;
  private readonly at: Vector3;
  private readonly headingRad: number;
  private readonly phaseS: number;
  private readonly pose = restPose();
  private readonly cloth: Color;
  private readonly accent: Color;
  private readonly sizeM: number;
  /** 0 busy with the work, 1 greeting the rider. */
  private greet = 0;
  private neckRad = 0;
  private turnRad = 0;

  constructor(
    person: ScenePerson,
    materials: LifeMaterials,
    /** Feet within the scene, y up. */
    at: Vector3,
    headingRad: number,
    phaseS: number,
  ) {
    this.person = person;
    this.at = at;
    this.headingRad = headingRad;
    this.phaseS = phaseS;
    this.sizeM = person.size ?? 1;
    this.cloth = new Color(person.coat);
    this.accent = new Color(person.headwear?.paint ?? PAINT.saffron);
    this.batch = new LifeBatch(scenePersonGeometry(person), materials, 1, true);
    this.update(0, 0, 0, false);
  }

  get object(): Object3D {
    return this.batch.mesh;
  }

  get greeting(): number {
    return this.greet;
  }

  /** bearingRad is the way to the rider, clockwise from north. */
  update(timeS: number, dtS: number, bearingRad: number, greets: boolean): void {
    const { pose, person } = this;
    const seated = isSeated(person);
    const t = timeS + this.phaseS;
    this.greet += ((greets ? 1 : 0) - this.greet) * Math.min(1, dtS * GREET_PER_S);
    const { greet } = this;
    // Positive to the left of the body, as rotations around the upright axis are.
    const wantedRad = greets ? this.headingRad - bearingRad : 0;
    // Whoever stands turns the feet too, the shorter way round, and waves at the rider in front.
    // The string of a kite would not follow the hand.
    if (!seated && person.does !== 'kite')
      this.turnRad += wrapRad(wantedRad - this.turnRad) * Math.min(1, dtS * TURN_PER_S);
    const leftRad = greets ? wrapRad(wantedRad - this.turnRad) : 0;
    const neckRad = Math.max(-MAX_NECK_RAD, Math.min(MAX_NECK_RAD, leftRad));
    this.neckRad += (neckRad - this.neckRad) * Math.min(1, dtS * NECK_PER_S);

    let bendRad = 0;
    let left = 0.06 + 0.04 * Math.sin(t * 1.3);
    let right = 0.06 - 0.04 * Math.sin(t * 1.3);
    let nodRad = 0.03 * Math.sin(t * 0.9);
    if (person.does === 'grill') {
      left = 0.8 + 0.08 * Math.sin(t * 1.1);
      right = GRILL_RAD + 0.24 * Math.sin(t * 8);
      nodRad = -0.24 + 0.05 * Math.sin(t * 0.7);
    } else if (person.does === 'sit') {
      left = right = 0.8;
      nodRad = -0.08 + 0.05 * Math.sin(t * 0.8);
    } else if (person.does === 'offer') {
      left = OFFER_RAD + 0.05 * Math.sin(t * 1.6);
      right = 0.5 + 0.05 * Math.sin(t * 1.4);
    } else if (person.does === 'kite') {
      left = KITE_RAD + 0.14 * Math.sin(t * 1.9);
      right = 1.2 + 0.2 * Math.sin(t * 1.9 + 1);
      nodRad = 0.3;
    } else if (person.does === 'harvest') {
      const swing = Math.sin(t * 2.6);
      bendRad = (HARVEST_LEAN_RAD + 0.07 * swing) * (1 - greet);
      left = 0.55 + 0.12 * swing;
      right = 0.6 + 0.5 * swing;
      nodRad = 0.2;
    }
    // Whatever the left hand holds out stays level.
    if (person.holds && person.does !== 'grill' && person.does !== 'harvest')
      left = Math.max(left, OFFER_RAD);
    pose.armLeft = left + (person.does === 'harvest' ? bendRad - left * greet * 0.8 : 0);
    pose.armRight = mix(right + (person.does === 'harvest' ? bendRad : 0), 0, greet);
    pose.armRightOut = (WAVE_RAD + 0.32 * Math.sin(t * 8.5)) * greet;
    pose.legA = pose.legB = bendRad;
    pose.headPitch = mix(nodRad, 0.05, greet);
    pose.headYaw = this.neckRad;
    pose.tail = t * 5;

    const { sizeM } = this;
    // A small spring while waving, which reads from further away than the hand does.
    const hop = seated
      ? 0
      : 0.05 * greet * Math.abs(Math.sin(t * 4.25)) * (person.age === 'child' ? 2 : 1);
    position.copy(this.at);
    position.y += hop * sizeM;
    spin.setFromAxisAngle(Y, -this.headingRad + this.turnRad);
    base.compose(position, spin, scale.setScalar(sizeM));
    if (bendRad > 1e-3) {
      lean.setFromAxisAngle(X, -bendRad);
      // The hips move back over the feet as somebody bends.
      position.set(0, HIP_Y, 0.12 * bendRad);
      base.multiply(hips.compose(position, lean, scale.setScalar(1)));
      base.multiply(hips.makeTranslation(0, -HIP_Y, 0));
    }
    this.batch.begin();
    this.batch.add(
      base,
      pose,
      person.headwear?.kind === 'headscarf' ? 1 : 2,
      this.cloth,
      this.accent,
    );
    this.batch.end();
  }

  dispose(): void {
    this.batch.dispose();
    this.batch.mesh.removeFromParent();
  }
}
