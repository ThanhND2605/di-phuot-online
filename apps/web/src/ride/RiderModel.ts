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

export class RiderModel {
  readonly group = new Group();
  private lean = new Group();
  private geometries = new Set<BufferGeometry>();
  private materials = new Set<MeshLambertMaterial>();

  constructor() {
    this.group.add(this.lean);
    const coral = this.material('#ff795e');
    const teal = this.material('#36c9bd');
    const yellow = this.material('#ffe078');
    const dark = this.material('#303a50');
    const metal = this.material('#b9d4df');
    const skin = this.material('#ffd4ac');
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
    // Oversized helmet and a contrasting backpack keep the rider readable from behind.
    this.part(ball, teal, 0, 1.38, 0.14, 0.31, 0.45, 0.25);
    this.part(box, yellow, 0, 1.39, 0.39, 0.4, 0.48, 0.22);
    this.part(ball, skin, 0, 1.99, 0.04, 0.37, 0.38, 0.35);
    this.part(
      new SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
      coral,
      0,
      2.05,
      0.04,
      0.42,
      0.43,
      0.4,
    );
    this.part(box, cream, 0, 2.3, -0.03, 0.1, 0.06, 0.59);
    this.part(ball, dark, 0, 2.03, -0.29, 0.31, 0.15, 0.12);
    for (const side of [-1, 1]) {
      this.part(box, dark, side * 0.3, 0.92, 0.17, 0.19, 0.43, 0.24).rotation.x = -0.25;
      this.part(box, cream, side * 0.32, 0.7, 0.03, 0.22, 0.14, 0.38);
      this.part(box, teal, side * 0.32, 1.4, -0.27, 0.17, 0.18, 0.72).rotation.x = -0.25;
      this.part(ball, skin, side * 0.39, 1.32, -0.67, 0.12, 0.12, 0.12);
    }
  }

  private material(color: string) {
    const material = new MeshLambertMaterial({ color });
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
    this.lean.add(mesh);
    return mesh;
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
    this.group.rotation.set(Math.atan(grade), -point.headingRad, 0, 'YXZ');
    this.lean.rotation.z = -state.leanRad;
  }

  dispose() {
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.geometries.clear();
    this.materials.clear();
    this.group.clear();
    this.lean.clear();
  }
}
