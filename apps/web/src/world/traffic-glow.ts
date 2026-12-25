import {
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from 'three';
import type { Camera } from 'three';

const SIDES = 14;
/** Bright core, then a halo that fades out; vertex colours need no texture. */
const RINGS = [
  { radius: 0.34, alpha: 0.95 },
  { radius: 0.6, alpha: 0.38 },
  { radius: 1, alpha: 0 },
] as const;
/** Pulls a glow out of the bodywork it sits on. */
const TOWARDS_CAMERA_M = 0.3;

function disc(): BufferGeometry {
  const positions = [0, 0, 0];
  const colors = [1, 1, 1, 1];
  const index: number[] = [];
  for (const { radius, alpha } of RINGS)
    for (let i = 0; i < SIDES; i++) {
      const angle = (i / SIDES) * Math.PI * 2;
      positions.push(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
      colors.push(1, 1, 1, alpha);
    }
  for (let i = 0; i < SIDES; i++) {
    const next = (i + 1) % SIDES;
    index.push(0, 1 + i, 1 + next);
    for (let ring = 1; ring < RINGS.length; ring++) {
      const inner = 1 + (ring - 1) * SIDES;
      const outer = inner + SIDES;
      index.push(inner + i, outer + i, outer + next, inner + i, outer + next, inner + next);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 4));
  geometry.setIndex(index);
  return geometry;
}

/** Every lit lamp of the traffic in one draw call; discs that face the camera, no real lights. */
export class TrafficGlow {
  readonly mesh: InstancedMesh<BufferGeometry, MeshBasicMaterial>;
  private readonly capacity: number;
  private readonly matrix = new Matrix4();
  private readonly towards = new Vector3();
  private readonly scale = new Vector3();
  private readonly turn = new Quaternion();

  constructor(capacity: number) {
    this.capacity = capacity;
    // Not additive: against a bright sky an additive headlight would disappear by day.
    const material = new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.mesh = new InstancedMesh(disc(), material, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.setColorAt(0, new Color());
    this.mesh.instanceColor?.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  begin(camera: Camera) {
    this.mesh.count = 0;
    camera.getWorldQuaternion(this.turn);
  }

  /** at is moved a little towards the camera. */
  add(at: Vector3, radiusM: number, color: Color, camera: Camera) {
    const i = this.mesh.count;
    if (i >= this.capacity || radiusM <= 0) return;
    this.mesh.count++;
    this.towards.copy(camera.position).sub(at).normalize();
    at.addScaledVector(this.towards, TOWARDS_CAMERA_M);
    this.mesh.setMatrixAt(
      i,
      this.matrix.compose(at, this.turn, this.scale.set(radiusM, radiusM, radiusM)),
    );
    this.mesh.setColorAt(i, color);
  }

  end() {
    this.mesh.visible = this.mesh.count > 0;
    if (!this.mesh.visible) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
