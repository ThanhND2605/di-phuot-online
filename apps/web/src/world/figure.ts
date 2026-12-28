import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';
import type { Triple } from '../look/shapes';
import { JOINT, TINT, type Joint, type Tint } from './life-rig';

export interface FigureStyle {
  /** The colour is then a share of the clothes or of the accent colour of each body. */
  tint?: Tint;
  /** Only drawn for bodies wearing this outfit; people and animals have two, vehicles three. */
  option?: 1 | 2 | 3;
  /** As in ToonMaterial: lamps above 0, skin below. */
  glow?: number;
}
type FigurePaint = string | ((x: number, y: number, z: number) => string);

/** Merges shapes into one geometry that LifeBatch can draw many times in different poses. */
export class Figure {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly glow: number[] = [];
  private readonly rig: number[] = [];
  private readonly look: number[] = [];
  private readonly index: number[] = [];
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

  add(source: BufferGeometry, paint: FigurePaint, style: FigureStyle = {}): this {
    const { x, y, z } = this.pivot;
    const colorAt = typeof paint === 'string' ? undefined : paint;
    const color = new Color();
    if (typeof paint === 'string') color.set(paint);
    // Colours are read before the part is turned into its rest pose.
    const colors: number[] = [];
    const position = source.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      if (colorAt) color.set(colorAt(position.getX(i), position.getY(i), position.getZ(i)));
      colors.push(color.r, color.g, color.b);
    }
    if (this.bindRad) source.translate(-x, -y, -z).rotateX(-this.bindRad).translate(x, y, z);
    const normal = source.getAttribute('normal');
    const base = this.position.length / 3;
    for (let i = 0; i < position.count; i++) {
      this.position.push(position.getX(i), position.getY(i), position.getZ(i));
      this.normal.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.glow.push(style.glow ?? 0);
      this.rig.push(x, y, z, this.joint);
      this.look.push(style.tint ?? TINT.none, style.option ?? 0);
    }
    for (const value of colors) this.color.push(value);
    const { index } = source;
    const count = index?.count ?? position.count;
    for (let i = 0; i < count; i++) this.index.push(base + (index?.getX(i) ?? i));
    source.dispose();
    return this;
  }

  /** shiftZ centres a body whose load or legs reach further on one side. */
  finish(shiftZ = 0): BufferGeometry {
    if (shiftZ) {
      for (let i = 2; i < this.position.length; i += 3) this.position[i]! += shiftZ;
      for (let i = 2; i < this.rig.length; i += 4) this.rig[i]! += shiftZ;
    }
    const geometry = new BufferGeometry();
    for (const [name, values, size] of [
      ['position', this.position, 3],
      ['normal', this.normal, 3],
      ['color', this.color, 3],
      ['glow', this.glow, 1],
      ['aRig', this.rig, 4],
      ['aLook', this.look, 2],
    ] as const)
      geometry.setAttribute(name, new Float32BufferAttribute(values, size));
    geometry.setIndex(this.index);
    return geometry;
  }
}
