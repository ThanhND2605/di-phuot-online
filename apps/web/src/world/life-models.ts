import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { LifeKind } from '@phuot/shared';
import { JOINT, TINT, type Joint, type Tint } from './life-rig';

// Same family as VillagerModel and the houses, so nobody looks pasted in.
const skin = '#ffd4ac';
const blush = '#ffab8f';
const ink = '#303a50';
const cream = '#fff7df';
const bamboo = '#c79a5f';
const bambooDark = '#94693f';
const straw = '#f0d79a';
const leaf = '#86ab5c';
const corn = '#ffd25e';
const coral = '#ff795e';
const white = '#ffffff';

export type Triple = readonly [number, number, number];
interface PartStyle {
  color: string;
  tint?: Tint;
  /** Only drawn for bodies wearing this outfit; people and animals have two, vehicles three. */
  option?: 1 | 2 | 3;
  rotation?: Triple;
}

/** Merges coloured primitives into one geometry carrying joint and outfit data per vertex. */
export class Sculpture {
  private readonly ball = new SphereGeometry(1, 10, 6);
  private readonly bead = new SphereGeometry(1, 6, 3);
  private readonly dome = new SphereGeometry(1, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2);
  private readonly cube = new BoxGeometry(1, 1, 1);
  private readonly primitives: BufferGeometry[] = [this.ball, this.bead, this.dome, this.cube];
  private readonly pieces: BufferGeometry[] = [];
  private joint: Joint = JOINT.body;
  private readonly pivot = new Vector3();
  private bindRad = 0;

  /** Parts added next turn around this pivot; they are placed as seen at bindRad. */
  on(joint: Joint, pivot: Triple = [0, 0, 0], bindRad = 0): this {
    this.joint = joint;
    this.pivot.set(...pivot);
    this.bindRad = bindRad;
    return this;
  }

  private add(source: BufferGeometry, at: Triple, scale: Triple, style: PartStyle) {
    const piece = source.clone();
    piece.deleteAttribute('uv');
    piece.applyMatrix4(
      new Matrix4().compose(
        new Vector3(...at),
        new Quaternion().setFromEuler(new Euler(...(style.rotation ?? [0, 0, 0]))),
        new Vector3(...scale),
      ),
    );
    if (this.bindRad) {
      const { x, y, z } = this.pivot;
      piece.translate(-x, -y, -z).rotateX(-this.bindRad).translate(x, y, z);
    }
    const count = piece.getAttribute('position').count;
    const { r, g, b } = new Color(style.color);
    const color = new Float32Array(count * 3);
    const rig = new Float32Array(count * 4);
    const look = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      color.set([r, g, b], i * 3);
      rig.set([this.pivot.x, this.pivot.y, this.pivot.z, this.joint], i * 4);
      look.set([style.tint ?? TINT.none, style.option ?? 0], i * 2);
    }
    piece.setAttribute('color', new Float32BufferAttribute(color, 3));
    piece.setAttribute('aRig', new Float32BufferAttribute(rig, 4));
    piece.setAttribute('aLook', new Float32BufferAttribute(look, 2));
    this.pieces.push(piece);
    return this;
  }

  round(at: Triple, scale: Triple, style: PartStyle) {
    return this.add(this.ball, at, scale, style);
  }
  small(at: Triple, scale: Triple, style: PartStyle) {
    return this.add(this.bead, at, scale, style);
  }
  cap(at: Triple, scale: Triple, style: PartStyle) {
    return this.add(this.dome, at, scale, style);
  }
  box(at: Triple, scale: Triple, style: PartStyle) {
    return this.add(this.cube, at, scale, style);
  }
  tube(at: Triple, top: number, bottom: number, height: number, sides: number, style: PartStyle) {
    const tube = new CylinderGeometry(top, bottom, height, sides);
    this.primitives.push(tube);
    return this.add(tube, at, [1, 1, 1], style);
  }
  arc(at: Triple, radius: number, thickness: number, sweepRad: number, style: PartStyle) {
    const arc = new TorusGeometry(radius, thickness, 5, 7, sweepRad);
    this.primitives.push(arc);
    return this.add(arc, at, [1, 1, 1], style);
  }

  /** shiftZ centres a body whose load or legs reach further on one side. */
  finish(shiftZ = 0): BufferGeometry {
    const merged = mergeGeometries(this.pieces);
    for (const piece of [...this.pieces, ...this.primitives]) piece.dispose();
    if (shiftZ) {
      merged.translate(0, 0, shiftZ);
      const rig = merged.getAttribute('aRig');
      for (let i = 0; i < rig.count; i++) rig.setZ(i, rig.getZ(i) + shiftZ);
    }
    return merged;
  }
}

export const HEAD_PIVOT_M = 1.36;
const SHOULDER_Y = 1.24;
const HIP_Y = 0.72;

export function face(s: Sculpture, y: number, z: number, size: number) {
  s.round([0, y, z], [0.33 * size, 0.34 * size, 0.3 * size], { color: skin });
  for (const side of [-1, 1]) {
    s.small([side * 0.125 * size, y - 0.01, z - 0.285 * size], [0.036, 0.052, 0.022], {
      color: ink,
    });
    s.small(
      [side * 0.2 * size, y - 0.1 * size, z - 0.235 * size],
      [0.05 * size, 0.032 * size, 0.022],
      { color: blush },
    );
  }
}

function arms(s: Sculpture, y: number, reach: number) {
  for (const side of [-1, 1]) {
    s.on(side < 0 ? JOINT.armLeft : JOINT.armRight, [side * 0.27, y, 0]);
    s.box([side * 0.29, y - 0.2 * reach, 0], [0.13, 0.44 * reach, 0.15], {
      color: white,
      tint: TINT.cloth,
    });
    s.box([side * 0.29, y - 0.4 * reach, 0], [0.145, 0.07, 0.165], {
      color: white,
      tint: TINT.accent,
    });
    s.small([side * 0.29, y - 0.49 * reach, 0], [0.075, 0.085, 0.08], { color: skin });
  }
}

function legs(s: Sculpture, trousers: string) {
  for (const side of [-1, 1]) {
    s.on(side < 0 ? JOINT.legA : JOINT.legB, [side * 0.13, HIP_Y, 0]);
    s.box([side * 0.13, 0.4, 0], [0.17, 0.64, 0.18], { color: trousers });
    s.box([side * 0.13, 0.055, -0.045], [0.17, 0.11, 0.27], { color: '#6d5a48' });
  }
}

/** Jacket, belt and arms: what every standing adult and child shares. */
function upperBody(s: Sculpture) {
  s.on(JOINT.body);
  s.round([0, 1.04, 0], [0.27, 0.35, 0.21], { color: white, tint: TINT.cloth });
  s.tube([0, 0.84, 0], 0.235, 0.25, 0.09, 10, { color: white, tint: TINT.accent });
  // The crossed collar is what makes a jacket read as highland dress from the road.
  for (const side of [-1, 1])
    s.box([side * 0.07, 1.17, -0.195], [0.05, 0.27, 0.03], {
      color: white,
      tint: TINT.accent,
      rotation: [0.25, 0, side * -0.5],
    });
  arms(s, SHOULDER_Y, 1);
}

function skirt(s: Sculpture, option?: 1 | 2) {
  s.on(JOINT.body);
  s.tube([0, 0.62, 0], 0.22, 0.35, 0.46, 10, { color: white, tint: TINT.cloth, option });
  s.tube([0, 0.42, 0], 0.342, 0.362, 0.08, 10, { color: white, tint: TINT.accent, option });
}

function jacketHem(s: Sculpture, option?: 1 | 2) {
  s.on(JOINT.body);
  s.tube([0, 0.74, 0], 0.23, 0.26, 0.18, 10, { color: white, tint: TINT.cloth, option });
}

function headWrap(s: Sculpture, y: number, option?: 1 | 2) {
  s.cap([0, y + 0.06, 0.02], [0.37, 0.33, 0.34], { color: white, tint: TINT.cloth, option });
  s.tube([0, y + 0.1, 0.02], 0.365, 0.37, 0.08, 10, { color: white, tint: TINT.accent, option });
}

function beret(s: Sculpture, y: number, option?: 1 | 2) {
  s.cap([0, y + 0.05, 0.035], [0.345, 0.3, 0.315], { color: '#3a3034', option });
  s.round([0.02, y + 0.31, 0.02], [0.33, 0.085, 0.31], { color: ink, option });
}

function walker(): BufferGeometry {
  const s = new Sculpture();
  legs(s, ink);
  upperBody(s);
  skirt(s, 1);
  jacketHem(s, 2);
  // Gùi: the open basket carried on the back.
  s.on(JOINT.body);
  s.tube([0, 1.0, 0.29], 0.18, 0.11, 0.5, 8, { color: bamboo });
  s.tube([0, 1.24, 0.29], 0.19, 0.19, 0.05, 8, { color: bambooDark });
  s.tube([0, 0.95, 0.29], 0.165, 0.155, 0.04, 8, { color: bambooDark });
  for (const side of [-1, 1]) {
    s.box([side * 0.17, 1.19, -0.17], [0.05, 0.34, 0.05], {
      color: bambooDark,
      rotation: [-0.3, 0, 0],
    });
    s.box([side * 0.17, 1.34, 0.03], [0.05, 0.05, 0.36], { color: bambooDark });
  }
  s.small([-0.06, 1.31, 0.27], [0.12, 0.13, 0.11], { color: leaf, option: 1 });
  s.small([0.07, 1.29, 0.32], [0.1, 0.11, 0.11], { color: '#9dbb6a', option: 1 });
  for (const [x, z] of [
    [-0.08, 0.26],
    [0.07, 0.27],
    [0, 0.36],
  ] as const)
    s.small([x, 1.32, z], [0.05, 0.13, 0.05], { color: corn, option: 2 });
  s.on(JOINT.head, [0, HEAD_PIVOT_M, 0]);
  face(s, 1.65, 0, 1);
  headWrap(s, 1.65, 1);
  beret(s, 1.65, 2);
  return s.finish(-0.075);
}

function child(): BufferGeometry {
  const s = new Sculpture();
  legs(s, '#5b707d');
  upperBody(s);
  skirt(s, 1);
  jacketHem(s, 2);
  s.on(JOINT.head, [0, HEAD_PIVOT_M, 0]);
  face(s, 1.72, 0, 1.22);
  s.cap([0, 1.77, 0.045], [0.425, 0.4, 0.39], { color: '#3a3034' });
  for (const side of [-1, 1]) {
    s.small([side * 0.34, 2.02, 0.05], [0.12, 0.12, 0.12], { color: '#3a3034', option: 1 });
    s.small([side * 0.31, 1.95, 0.02], [0.07, 0.05, 0.07], { color: coral, option: 1 });
  }
  // The little embroidered cap with a pompom.
  s.cap([0, 1.86, 0.03], [0.4, 0.37, 0.37], { color: white, tint: TINT.accent, option: 2 });
  s.small([0, 2.25, 0.03], [0.08, 0.08, 0.08], { color: coral, option: 2 });
  return s.finish();
}

export const FARMER_ARM_RAD = 0.7;
function farmer(): BufferGeometry {
  const s = new Sculpture();
  legs(s, '#4c5262');
  upperBody(s);
  jacketHem(s);
  s.on(JOINT.head, [0, HEAD_PIVOT_M, 0]);
  face(s, 1.62, 0, 1);
  s.cap([0, 1.64, 0.04], [0.345, 0.3, 0.32], { color: '#3a3034' });
  // Headscarf under the hat, tied at the chin.
  s.tube([0, 1.41, 0], 0.24, 0.27, 0.09, 8, { color: white, tint: TINT.accent, option: 1 });
  s.tube([0, 1.97, 0.01], 0.02, 0.5, 0.34, 12, { color: straw });
  s.tube([0, 1.795, 0.01], 0.505, 0.505, 0.025, 12, { color: '#d9b873' });
  // The hoe stands on the ground when the arm rests at FARMER_ARM_RAD.
  s.on(JOINT.armLeft, [-0.27, SHOULDER_Y, 0], FARMER_ARM_RAD);
  s.box([-0.29, 0.78, -0.33], [0.045, 1.4, 0.045], {
    color: bambooDark,
    rotation: [0.12, 0, 0],
  });
  s.box([-0.29, 0.1, -0.45], [0.2, 0.05, 0.17], { color: '#8d99a3', rotation: [-0.5, 0, 0] });
  return s.finish(0.04);
}

export const SITTER_ARM_RAD = 0.8;
export const SITTER_SHOULDER_Y = 0.88;
function sitter(): BufferGeometry {
  const s = new Sculpture();
  // The low plastic stool in front of every noodle shop.
  s.tube([0, 0.27, 0.06], 0.17, 0.17, 0.05, 8, { color: white, tint: TINT.accent });
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      s.box([x * 0.12, 0.125, 0.06 + z * 0.12], [0.05, 0.25, 0.05], {
        color: white,
        tint: TINT.accent,
      });
  s.round([0, 0.66, 0.05], [0.27, 0.35, 0.22], { color: white, tint: TINT.cloth });
  s.tube([0, 0.42, 0.03], 0.22, 0.27, 0.16, 10, { color: white, tint: TINT.cloth });
  for (const side of [-1, 1]) {
    s.box([side * 0.07, 0.8, -0.155], [0.045, 0.24, 0.03], {
      color: cream,
      rotation: [0.25, 0, side * -0.45],
    });
    s.box([side * 0.13, 0.38, -0.13], [0.16, 0.16, 0.3], { color: ink });
    s.box([side * 0.13, 0.2, -0.24], [0.14, 0.34, 0.14], { color: ink });
    s.box([side * 0.13, 0.045, -0.27], [0.15, 0.09, 0.22], { color: '#6d5a48' });
  }
  arms(s, SITTER_SHOULDER_Y, 0.85);
  s.on(JOINT.armLeft, [-0.27, SITTER_SHOULDER_Y, 0], SITTER_ARM_RAD);
  s.tube([-0.27, 0.66, -0.31], 0.055, 0.04, 0.09, 8, { color: cream });
  s.on(JOINT.head, [0, 0.99, 0.03]);
  face(s, 1.27, 0.03, 1);
  headWrap(s, 1.27, 1);
  beret(s, 1.27, 2);
  // Grandfather's beard.
  s.small([0, 1.05, -0.2], [0.13, 0.14, 0.08], { color: '#f3efe6', option: 2 });
  return s.finish(0.05);
}

interface LegSpec {
  hipY: number;
  spread: number;
  front: number;
  back: number;
  width: number;
  hoof: string;
  color?: string;
}
/** Diagonal pairs share a joint, which is how four-legged animals really walk. */
function fourLegs(s: Sculpture, leg: LegSpec) {
  for (const side of [-1, 1])
    for (const z of [leg.front, leg.back]) {
      const pairA = side < 0 === (z === leg.front);
      s.on(pairA ? JOINT.legA : JOINT.legB, [side * leg.spread, leg.hipY, z]);
      s.box(
        [side * leg.spread, (leg.hipY + 0.06) / 2 + 0.05, z],
        [leg.width, leg.hipY, leg.width],
        leg.color ? { color: leg.color } : { color: white, tint: TINT.cloth },
      );
      s.box([side * leg.spread, 0.05, z - 0.01], [leg.width * 1.15, 0.1, leg.width * 1.25], {
        color: leg.hoof,
      });
    }
}

function eyes(s: Sculpture, x: number, y: number, z: number, size: number) {
  for (const side of [-1, 1])
    s.small([side * x, y, z], [size * 0.7, size, size * 0.8], { color: '#22222c' });
}

function buffalo(): BufferGeometry {
  const s = new Sculpture();
  const coat = { color: white, tint: TINT.cloth };
  fourLegs(s, { hipY: 0.62, spread: 0.23, front: -0.42, back: 0.5, width: 0.19, hoof: '#3a3440' });
  s.on(JOINT.body);
  s.round([0, 0.93, 0.08], [0.4, 0.4, 0.78], coat);
  s.round([0, 1.04, -0.38], [0.35, 0.36, 0.4], coat);
  s.on(JOINT.tail, [0, 1.12, 0.8]);
  s.box([0, 0.86, 0.82], [0.055, 0.56, 0.055], { ...coat, rotation: [-0.1, 0, 0] });
  s.small([0, 0.56, 0.85], [0.07, 0.12, 0.07], { color: '#3a3440' });
  s.on(JOINT.head, [0, 1.1, -0.55]);
  s.round([0, 1.13, -0.68], [0.22, 0.24, 0.3], coat);
  s.round([0, 1.14, -0.9], [0.21, 0.22, 0.24], coat);
  s.round([0, 1.04, -1.05], [0.165, 0.14, 0.14], { color: '#8b7f86' });
  for (const side of [-1, 1])
    s.small([side * 0.07, 1.07, -1.17], [0.028, 0.03, 0.02], { color: '#22222c' });
  eyes(s, 0.18, 1.2, -1.0, 0.05);
  for (const side of [-1, 1]) {
    s.box([side * 0.31, 1.16, -0.84], [0.22, 0.09, 0.05], {
      ...coat,
      rotation: [0, 0, side * -0.25],
    });
    // Swept-back crescents: the outline that says "buffalo" from far away.
    s.arc([side * 0.17, 1.42, -0.68], 0.25, 0.05, Math.PI * 0.95, {
      color: '#5a5058',
      rotation: [-1.05, 0, side > 0 ? -1.45 : 1.45 + Math.PI * 0.05],
    });
  }
  return s.finish(0.15);
}

function goat(): BufferGeometry {
  const s = new Sculpture();
  const coat = { color: white, tint: TINT.cloth };
  fourLegs(s, { hipY: 0.5, spread: 0.13, front: -0.24, back: 0.27, width: 0.09, hoof: '#4b423e' });
  s.on(JOINT.body);
  s.round([0, 0.65, 0.02], [0.23, 0.24, 0.42], coat);
  s.on(JOINT.tail, [0, 0.76, 0.4]);
  s.box([0, 0.83, 0.42], [0.08, 0.16, 0.07], { ...coat, rotation: [-0.4, 0, 0] });
  s.on(JOINT.head, [0, 0.74, -0.3]);
  s.box([0, 0.86, -0.36], [0.14, 0.32, 0.17], { ...coat, rotation: [0.3, 0, 0] });
  s.round([0, 1.06, -0.46], [0.145, 0.15, 0.2], coat);
  s.small([0, 1.01, -0.62], [0.085, 0.075, 0.07], { color: '#e8b3a4' });
  s.box([0, 0.86, -0.56], [0.05, 0.13, 0.045], { color: '#f4ead8' });
  eyes(s, 0.115, 1.1, -0.55, 0.036);
  for (const side of [-1, 1]) {
    s.box([side * 0.065, 1.25, -0.38], [0.045, 0.22, 0.05], {
      color: '#7a6650',
      rotation: [0.5, 0, side * -0.12],
    });
    s.box([side * 0.19, 1.07, -0.41], [0.15, 0.05, 0.08], {
      ...coat,
      rotation: [0, 0, side * -0.35],
    });
  }
  // A brass bell on one outfit: the leader of the flock.
  s.small([0, 0.74, -0.47], [0.06, 0.07, 0.06], { color: '#e3a857', option: 1 });
  return s.finish(0.1);
}

function pig(): BufferGeometry {
  const s = new Sculpture();
  const coat = { color: white, tint: TINT.cloth };
  fourLegs(s, {
    hipY: 0.24,
    spread: 0.12,
    front: -0.17,
    back: 0.2,
    width: 0.1,
    hoof: '#d9a195',
  });
  s.on(JOINT.body);
  s.round([0, 0.35, 0.03], [0.215, 0.23, 0.34], coat);
  s.on(JOINT.tail, [0, 0.44, 0.34]);
  s.arc([0, 0.48, 0.37], 0.045, 0.016, Math.PI * 1.6, { ...coat, rotation: [0, 1.2, 0] });
  s.on(JOINT.head, [0, 0.4, -0.2]);
  s.round([0, 0.4, -0.31], [0.16, 0.16, 0.17], coat);
  s.tube([0, 0.37, -0.46], 0.07, 0.085, 0.09, 8, {
    color: '#eda99c',
    rotation: [Math.PI / 2, 0, 0],
  });
  eyes(s, 0.1, 0.45, -0.425, 0.03);
  for (const side of [-1, 1])
    s.box([side * 0.12, 0.54, -0.29], [0.11, 0.13, 0.035], {
      ...coat,
      rotation: [-0.5, 0, side * -0.5],
    });
  return s.finish(0.07);
}

function dog(): BufferGeometry {
  const s = new Sculpture();
  const coat = { color: white, tint: TINT.cloth };
  const pale = { color: white, tint: TINT.accent };
  fourLegs(s, { hipY: 0.32, spread: 0.095, front: -0.15, back: 0.17, width: 0.08, hoof: cream });
  s.on(JOINT.body);
  s.round([0, 0.42, 0.02], [0.145, 0.15, 0.27], coat);
  s.small([0, 0.4, -0.17], [0.11, 0.12, 0.09], pale);
  s.on(JOINT.tail, [0, 0.49, 0.25]);
  // H'Mông dogs are born with a bobtail; the others carry theirs curled over the back.
  s.small([0, 0.52, 0.27], [0.045, 0.06, 0.045], { ...coat, option: 1 });
  s.arc([0, 0.58, 0.23], 0.09, 0.034, Math.PI * 1.25, {
    ...coat,
    option: 2,
    rotation: [0, -Math.PI / 2, 0],
  });
  s.on(JOINT.head, [0, 0.5, -0.19]);
  s.round([0, 0.62, -0.24], [0.145, 0.135, 0.135], coat);
  s.small([0, 0.575, -0.36], [0.07, 0.06, 0.085], pale);
  s.small([0, 0.6, -0.435], [0.028, 0.024, 0.02], { color: '#22222c' });
  eyes(s, 0.065, 0.65, -0.345, 0.024);
  for (const side of [-1, 1])
    s.box([side * 0.09, 0.755, -0.21], [0.075, 0.12, 0.04], {
      ...coat,
      rotation: [0, 0, side * -0.2],
    });
  return s.finish(0.05);
}

function chicken(): BufferGeometry {
  const s = new Sculpture();
  const coat = { color: white, tint: TINT.cloth };
  const plume = { color: white, tint: TINT.accent };
  for (const side of [-1, 1]) {
    s.on(side < 0 ? JOINT.legA : JOINT.legB, [side * 0.05, 0.14, 0]);
    s.box([side * 0.05, 0.075, 0], [0.022, 0.15, 0.022], { color: '#f2a63c' });
    s.box([side * 0.05, 0.01, -0.02], [0.06, 0.02, 0.08], { color: '#f2a63c' });
  }
  s.on(JOINT.body);
  s.small([0, 0.215, 0], [0.105, 0.105, 0.145], coat);
  for (const side of [-1, 1]) s.small([side * 0.1, 0.225, 0.02], [0.025, 0.065, 0.095], plume);
  s.on(JOINT.tail, [0, 0.24, 0.11]);
  s.box([0, 0.3, 0.14], [0.05, 0.13, 0.09], { ...plume, option: 1, rotation: [0.5, 0, 0] });
  s.box([0, 0.35, 0.15], [0.045, 0.24, 0.13], { ...plume, option: 2, rotation: [0.45, 0, 0] });
  s.on(JOINT.head, [0, 0.25, -0.08]);
  s.small([0, 0.36, -0.12], [0.065, 0.1, 0.065], coat);
  s.box([0, 0.36, -0.2], [0.03, 0.026, 0.06], { color: '#f2a63c' });
  s.box([0, 0.455, -0.115], [0.022, 0.06, 0.09], { color: '#e04b3f' });
  s.box([0, 0.315, -0.185], [0.025, 0.045, 0.02], { color: '#e04b3f' });
  for (const side of [-1, 1])
    s.box([side * 0.056, 0.385, -0.145], [0.014, 0.022, 0.022], { color: '#22222c' });
  return s.finish();
}

interface LifeModelSpec {
  build(): BufferGeometry;
  /** Hip height, which is also the leg length because soles stand at 0. */
  legM: number;
  halfStrideM: number;
  /** Ground distance between front and back feet; tilts long animals along a slope. */
  wheelbaseM: number;
  /** Size of a body relative to the sculpture; seeded within this range. */
  scale: { min: number; max: number };
  /** Reach of the unscaled resting body from its centre; group members keep it inside radiusM. */
  reachM: number;
  heightM: number;
  coats: readonly string[];
  accents: readonly string[];
}

const jackets = ['#58658d', '#46548a', '#92566b', '#4d7672', '#6f5c93'] as const;
const trims = ['#79c7bf', coral, corn, '#f2a0b0'] as const;

export const lifeModels: Record<LifeKind, LifeModelSpec> = {
  walker: {
    build: walker,
    legM: HIP_Y,
    halfStrideM: 0.2,
    wheelbaseM: 0,
    scale: { min: 0.93, max: 1 },
    reachM: 0.4,
    heightM: 2.04,
    coats: jackets,
    accents: trims,
  },
  child: {
    build: child,
    legM: HIP_Y,
    halfStrideM: 0.2,
    wheelbaseM: 0,
    scale: { min: 0.58, max: 0.7 },
    reachM: 0.46,
    heightM: 2.3,
    coats: ['#e8705c', '#4d8fb8', '#6fa869', '#d98bab', '#58658d'],
    accents: [corn, '#79c7bf', cream, coral],
  },
  farmer: {
    build: farmer,
    legM: HIP_Y,
    halfStrideM: 0.2,
    wheelbaseM: 0,
    scale: { min: 0.94, max: 1 },
    reachM: 0.6,
    heightM: 2.14,
    coats: ['#7a6f9b', '#5f7f6a', '#8a6248', '#58658d'],
    accents: ['#e88f7c', '#79c7bf', cream],
  },
  sitter: {
    build: sitter,
    legM: HIP_Y,
    halfStrideM: 0.2,
    wheelbaseM: 0,
    scale: { min: 0.93, max: 1 },
    reachM: 0.4,
    heightM: 1.7,
    coats: jackets,
    accents: ['#e2574c', '#4f93c9', '#5fae7b'],
  },
  buffalo: {
    build: buffalo,
    legM: 0.62,
    halfStrideM: 0.24,
    wheelbaseM: 0.92,
    scale: { min: 0.94, max: 1.05 },
    reachM: 1.2,
    heightM: 1.9,
    coats: ['#6a606c', '#5c5560', '#776a6c', '#d8aea0'],
    accents: [white],
  },
  goat: {
    build: goat,
    legM: 0.5,
    halfStrideM: 0.15,
    wheelbaseM: 0.51,
    scale: { min: 0.82, max: 1 },
    reachM: 0.62,
    heightM: 1.4,
    coats: ['#fff4e4', '#9a6c4c', '#e6cda6', '#5a4c46'],
    accents: [white],
  },
  pig: {
    build: pig,
    legM: 0.24,
    halfStrideM: 0.08,
    wheelbaseM: 0.37,
    scale: { min: 0.85, max: 1.12 },
    reachM: 0.48,
    heightM: 0.65,
    coats: ['#4b4450', '#453f48', '#5a4f55'],
    accents: [white],
  },
  dog: {
    build: dog,
    legM: 0.32,
    halfStrideM: 0.13,
    wheelbaseM: 0.32,
    scale: { min: 0.88, max: 1 },
    reachM: 0.4,
    heightM: 0.85,
    coats: ['#c98a4e', '#54484a', '#e5c08c', '#8a6248'],
    accents: [cream, '#f0dcb8'],
  },
  chicken: {
    build: chicken,
    legM: 0.14,
    halfStrideM: 0.05,
    wheelbaseM: 0,
    scale: { min: 0.95, max: 1.2 },
    reachM: 0.27,
    heightM: 0.5,
    coats: ['#c96f3b', '#fbf1dd', '#8d5a3c', '#5a4a52'],
    accents: ['#8a4a34', '#3f5a57', '#e2a457'],
  },
};
