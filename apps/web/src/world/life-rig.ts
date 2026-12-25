import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshDepthMaterial,
  MeshLambertMaterial,
  RGBADepthPacking,
  type BufferGeometry,
} from 'three';
import { ToonMaterial } from '../look/toon';
import type { ShaderPatch } from '../look/toon';

/**
 * Which part of a body a vertex moves with. One mesh per kind keeps a whole street to a handful
 * of draw calls, so limbs are turned in the vertex shader instead of being separate objects.
 */
export const JOINT = {
  body: 0,
  legA: 1,
  legB: 2,
  armLeft: 3,
  armRight: 4,
  head: 5,
  tail: 6,
} as const;
export type Joint = (typeof JOINT)[keyof typeof JOINT];
/** Vertices take their own colour, or are multiplied by the clothes or the accent colour. */
export const TINT = { none: 0, cloth: 1, accent: 2 } as const;
export type Tint = (typeof TINT)[keyof typeof TINT];

export interface LifePoseFrame {
  legA: number;
  legB: number;
  liftA: number;
  liftB: number;
  armLeft: number;
  armRight: number;
  /** Raises the right arm sideways: 0 hangs, about 2.6 is a wave. */
  armRightOut: number;
  tail: number;
  headPitch: number;
  headYaw: number;
}

export const restPose = (): LifePoseFrame => ({
  legA: 0,
  legB: 0,
  liftA: 0,
  liftB: 0,
  armLeft: 0,
  armRight: 0,
  armRightOut: 0,
  tail: 0,
  headPitch: 0,
  headYaw: 0,
});

/**
 * Leg angles after walking distM. The planted foot moves back exactly as fast as the body moves
 * forward, so it stays put on the ground at any speed. Returns how far the hips sink.
 */
export function walkLegs(
  pose: LifePoseFrame,
  distM: number,
  halfStrideM: number,
  legM: number,
  weight: number,
): number {
  const steps = distM / (2 * halfStrideM);
  const step = Math.floor(steps);
  const t = steps - step;
  const angle = Math.asin(Math.min(0.9, (halfStrideM * (1 - 2 * t) * weight) / legM));
  const lift = Math.sin(Math.PI * t) * legM * 0.14 * weight;
  const plantedA = step % 2 === 0;
  pose.legA = plantedA ? angle : -angle;
  pose.legB = -pose.legA;
  pose.liftA = plantedA ? 0 : lift;
  pose.liftB = plantedA ? lift : 0;
  return legM * (1 - Math.cos(angle));
}

const DECLARATIONS = /* glsl */ `
attribute vec4 aRig;
attribute vec2 aLook;
attribute vec4 iLegs;
attribute vec4 iArms;
attribute vec3 iHead;
vec3 lifeTurn(vec3 v) {
  float joint = aRig.w;
  if (joint < 0.5) return v;
  float x = 0.0;
  float y = 0.0;
  float z = 0.0;
  if (joint < 1.5) x = iLegs.x;
  else if (joint < 2.5) x = iLegs.y;
  else if (joint < 3.5) x = iArms.x;
  else if (joint < 4.5) { x = iArms.y; z = iArms.z; }
  else if (joint < 5.5) { x = iHead.x; y = iHead.y; }
  else z = iArms.w;
  float s = sin(x);
  float c = cos(x);
  v = vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z);
  s = sin(y);
  c = cos(y);
  v = vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x);
  s = sin(z);
  c = cos(z);
  return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z);
}
`;
const POSITION = /* glsl */ `
#include <begin_vertex>
transformed = aRig.xyz + lifeTurn(position - aRig.xyz);
if (aRig.w > 0.5 && aRig.w < 1.5) transformed.y += iLegs.z;
else if (aRig.w > 1.5 && aRig.w < 2.5) transformed.y += iLegs.w;
// Parts of the other outfit collapse to a point instead of needing a second mesh.
if (aLook.y > 0.5 && abs(aLook.y - iHead.z) > 0.5) transformed = vec3(0.0);
`;

const LIMBS: ShaderPatch = {
  key: 'limbs',
  apply(shader) {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${DECLARATIONS}attribute vec3 iCloth;\nattribute vec3 iAccent;`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
if (aLook.x > 1.5) vColor.rgb *= iAccent;
else if (aLook.x > 0.5) vColor.rgb *= iCloth;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\nobjectNormal = lifeTurn(objectNormal);',
      )
      .replace('#include <begin_vertex>', POSITION);
  },
};

/** Materials shared by every kind, so all of them use one shader program. */
export class LifeMaterials {
  readonly body = new ToonMaterial({ vertexColors: true }, { patch: LIMBS });
  // Without its own depth material a waving arm would cast the shadow of a hanging one.
  readonly depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });

  constructor() {
    this.depth.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${DECLARATIONS}`)
        .replace('#include <begin_vertex>', POSITION);
    };
  }

  dispose() {
    this.body.dispose();
    this.depth.dispose();
  }
}

/** Every visible body of one kind, rewritten each frame into buffers allocated once. */
export class LifeBatch {
  readonly mesh: InstancedMesh<BufferGeometry, MeshLambertMaterial>;
  readonly capacity: number;
  private readonly geometry: BufferGeometry;
  private readonly legs: InstancedBufferAttribute;
  private readonly arms: InstancedBufferAttribute;
  private readonly head: InstancedBufferAttribute;
  private readonly cloth: InstancedBufferAttribute;
  private readonly accent: InstancedBufferAttribute;

  constructor(
    geometry: BufferGeometry,
    materials: LifeMaterials,
    capacity: number,
    castShadow: boolean,
  ) {
    this.geometry = geometry;
    this.capacity = capacity;
    const attribute = (name: string, size: number) => {
      const buffer = new InstancedBufferAttribute(new Float32Array(capacity * size), size);
      buffer.setUsage(DynamicDrawUsage);
      geometry.setAttribute(name, buffer);
      return buffer;
    };
    this.legs = attribute('iLegs', 4);
    this.arms = attribute('iArms', 4);
    this.head = attribute('iHead', 3);
    this.cloth = attribute('iCloth', 3);
    this.accent = attribute('iAccent', 3);
    this.mesh = new InstancedMesh(geometry, materials.body, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.customDepthMaterial = materials.depth;
    this.mesh.castShadow = castShadow;
    this.mesh.receiveShadow = true;
    // Bodies are culled one by one before they get here; the batch itself has no fixed bounds.
    this.mesh.frustumCulled = false;
    this.begin();
    this.end();
  }

  begin() {
    this.mesh.count = 0;
  }

  add(matrix: Matrix4, pose: LifePoseFrame, option: number, cloth: Color, accent: Color): boolean {
    const i = this.mesh.count;
    if (i >= this.capacity) return false;
    this.mesh.count++;
    this.mesh.setMatrixAt(i, matrix);
    this.legs.setXYZW(i, pose.legA, pose.legB, pose.liftA, pose.liftB);
    this.arms.setXYZW(i, pose.armLeft, pose.armRight, pose.armRightOut, pose.tail);
    this.head.setXYZ(i, pose.headPitch, pose.headYaw, option);
    this.cloth.setXYZ(i, cloth.r, cloth.g, cloth.b);
    this.accent.setXYZ(i, accent.r, accent.g, accent.b);
    return true;
  }

  end() {
    this.mesh.visible = this.mesh.count > 0;
    if (!this.mesh.visible) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.legs.needsUpdate = this.arms.needsUpdate = this.head.needsUpdate = true;
    this.cloth.needsUpdate = this.accent.needsUpdate = true;
  }

  dispose() {
    this.mesh.dispose();
    this.geometry.dispose();
  }
}
