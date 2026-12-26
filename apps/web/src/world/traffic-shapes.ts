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
import { JOINT, TINT, type Joint, type Tint } from './life-rig';

const skin = '#ffd4ac';
const blush = '#ffab8f';
const ink = '#303a50';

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
