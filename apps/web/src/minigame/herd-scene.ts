import {
  Color,
  ConeGeometry,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  type Camera,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import {
  HERD_FIELD,
  herdHornReady,
  herdReachM,
  type CharacterLook,
  type Goat,
  type HerdState,
} from '@phuot/shared';
import { ActorResources, VillagerModel } from '../cutscene/actor-models';
import { RiderModel } from '../ride/RiderModel';
import { Baker } from './bake';
import type { MiniSceneModel } from './MiniScene';

export interface HerdFrame {
  board: HerdState;
  elapsedMs: number;
}

// Trục ngang của luật là x; y (tiến qua đường) thành chiều sâu, đi ra xa người chơi.
const depth = (y: number) => 1.2 - y;
const BIKE_Z = 3.5;
const HONK_MS = 450;
const coats = ['#fff7ec', '#8a6248', '#e9d3b0', '#4b423e'] as const;

class GoatModel {
  readonly group = new Group();
  private readonly body = new Group();
  private readonly neck = new Group();
  private readonly legs: Group[] = [];
  private readonly alarm = new Group();
  private readonly gather: number;

  constructor(resources: ActorResources, baker: Baker, index: number) {
    const coat = coats[index % coats.length]!;
    const p = resources.part.bind(resources);
    const { ball, box } = resources;
    this.gather = (index % 3) * 0.7;
    this.group.add(this.body, this.alarm);
    this.group.scale.setScalar(index % 4 === 3 ? 0.8 : 1.05);
    p(this.body, ball, coat, 0, 0.66, 0, 0.3, 0.29, 0.5);
    p(this.body, box, coat, 0, 0.86, 0.5, 0.1, 0.16, 0.09);
    this.body.add(this.neck);
    this.neck.position.set(0, 0.78, -0.4);
    p(this.neck, box, coat, 0, 0.14, -0.06, 0.18, 0.34, 0.2);
    p(this.neck, ball, coat, 0, 0.36, -0.2, 0.17, 0.17, 0.25);
    p(this.neck, box, '#e8a79a', 0, 0.31, -0.45, 0.1, 0.06, 0.05);
    p(this.neck, box, '#f4ead8', 0, 0.16, -0.36, 0.06, 0.14, 0.05);
    for (const side of [-1, 1]) {
      p(this.neck, ball, '#303a50', side * 0.13, 0.41, -0.32, 0.035, 0.045, 0.03);
      p(this.neck, box, '#6d5a48', side * 0.08, 0.56, -0.08, 0.05, 0.24, 0.06).rotation.x = 0.45;
      p(this.neck, box, coat, side * 0.23, 0.38, -0.13, 0.17, 0.06, 0.09).rotation.z = side * -0.35;
      for (const front of [-1, 1]) {
        const leg = new Group();
        leg.position.set(side * 0.17, 0.5, front * 0.3);
        p(leg, box, coat, 0, -0.18, 0, 0.1, 0.36, 0.1);
        p(leg, box, '#4b423e', 0, -0.4, 0, 0.11, 0.1, 0.12);
        this.body.add(leg);
        this.legs.push(leg);
      }
    }
    // Lục lạc trên cổ: chính là món quà của người chăn dê.
    if (index === 0) p(this.neck, ball, '#e3a857', 0, -0.02, -0.22, 0.09, 0.1, 0.09);
    p(this.alarm, box, '#d9533f', 0, 1.78, 0, 0.13, 0.36, 0.13);
    p(this.alarm, box, '#d9533f', 0, 1.48, 0, 0.13, 0.13, 0.13);
    this.alarm.visible = false;
    for (const part of [this.body, this.neck, this.alarm, ...this.legs]) baker.bake(part);
  }

  update(goat: Goat, timeS: number, dtS: number, index: number) {
    const { mode } = goat;
    const across = mode === 'across';
    const { x } = goat;
    const z = depth(goat.y) - (across ? this.gather : 0);
    // Luật chạy 20 bước/giây; làm mượt ở đây để hình không giật theo bước.
    const ease = 1 - Math.exp(-dtS * 14);
    if (!this.group.userData.placed) {
      this.group.position.set(x, 0, z);
      this.group.userData.placed = true;
    }
    this.group.position.x += (x - this.group.position.x) * ease;
    this.group.position.z += (z - this.group.position.z) * (across ? ease * 0.2 : ease);
    const moving = mode === 'run' || mode === 'startled';
    const facing =
      mode === 'run'
        ? 0
        : mode === 'startled'
          ? Math.PI
          : across
            ? 0.6 - (index % 4) * 0.4
            : goat.driftMps > 0
              ? -Math.PI / 2
              : Math.PI / 2;
    const turn = MathUtils.euclideanModulo(facing - this.group.rotation.y + Math.PI, Math.PI * 2);
    this.group.rotation.y += (turn - Math.PI) * (1 - Math.exp(-dtS * 9));
    const phase = timeS * (moving ? 15 : 5) + index;
    const stride = moving ? 0.65 : across ? 0 : 0.18;
    for (const [i, leg] of this.legs.entries())
      leg.rotation.x = Math.sin(phase + (i % 3 === 0 ? 0 : Math.PI)) * stride;
    this.body.position.y = moving ? Math.abs(Math.sin(phase)) * 0.13 : 0;
    // Dê gặm cỏ thì cúi đầu từng lúc; dê chạy thì ngẩng.
    const grazing = !moving && Math.sin(timeS * 0.9 + index * 1.7) > -0.2;
    this.neck.rotation.x +=
      ((grazing ? -1.15 : 0) - this.neck.rotation.x) * (1 - Math.exp(-dtS * 6));
    this.alarm.visible = mode === 'startled';
  }
}

export class HerdScene implements MiniSceneModel<HerdFrame> {
  readonly group = new Group();
  private readonly resources = new ActorResources();
  private readonly baker = new Baker();
  private readonly goats: GoatModel[];
  private readonly rider: RiderModel;
  private readonly herder: VillagerModel;
  private readonly plane = new PlaneGeometry(1, 1);
  private readonly cone = new ConeGeometry(1, 1, 7);
  private readonly ring = new RingGeometry(0.86, 1, 40);
  private readonly reach: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly wave: Mesh<RingGeometry, MeshBasicMaterial>;
  private bikeX = 0;

  constructor(count: number, look: CharacterLook, keepsakes: readonly string[]) {
    const { resources: r, group } = this;
    const flat = (color: string, z: number, length: number, y: number) => {
      const mesh = r.part(group, this.plane, color, 0, y, z, 90, length, 1);
      mesh.rotation.x = -Math.PI / 2;
    };
    flat('#a9c37e', -20, 70, -0.02);
    flat('#8f8c86', depth(HERD_FIELD.roadM / 2), 8, 0);
    flat('#cbb893', depth(0.7), 0.5, 0.01);
    flat('#cbb893', depth(9.3), 0.5, 0.01);
    for (let x = -15; x <= 15; x += 3)
      r.part(group, r.box, '#f3efe2', x, 0.01, depth(5), 1.5, 0.02, 0.14);
    // Cọc tiêu trắng đỏ bên kia đường cho ra dáng đường đèo.
    for (let x = -13.5; x <= 13.5; x += 4.5) {
      r.part(group, r.box, '#fff7ec', x, 0.35, depth(9.7), 0.18, 0.7, 0.18);
      r.part(group, r.box, '#d9533f', x, 0.62, depth(9.7), 0.19, 0.16, 0.19);
    }
    for (const [x, z, w, h, color] of [
      [-19, -27, 8, 15, '#8fa58a'],
      [-9, -33, 7, 19, '#9db0a2'],
      [1, -30, 6, 13, '#86a07f'],
      [9, -34, 8, 21, '#9db0a2'],
      [19, -27, 8, 14, '#8fa58a'],
    ] as const)
      r.part(group, this.cone, color, x, h / 2 - 0.5, z, w, h, w);
    for (const [x, z] of [
      [-8.5, -11.5],
      [-5.6, -14],
      [6.2, -13.4],
      [9.4, -11.2],
      [2.4, -16],
    ] as const) {
      r.part(group, r.box, '#8a6248', x, 0.6, z, 0.25, 1.2, 0.25);
      r.part(group, r.ball, '#7f9f62', x, 1.9, z, 1, 1.1, 1);
      r.part(group, r.ball, '#93b173', x + 0.5, 1.5, z + 0.3, 0.6, 0.6, 0.6);
    }
    // Tới đây nhóm chỉ có cảnh tĩnh, gộp hết vào một mesh.
    this.baker.bake(group);
    this.goats = Array.from({ length: count }, (_, index) => new GoatModel(r, this.baker, index));
    for (const goat of this.goats) group.add(goat.group);
    this.herder = new VillagerModel(r, 'hmong-indigo');
    this.herder.group.position.set(6.6, 0, -9.6);
    this.herder.group.rotation.y = Math.PI - 0.5;
    this.rider = new RiderModel(undefined, look);
    this.rider.setKeepsakes(keepsakes);
    this.rider.setPose(null, 'mounted');
    group.add(this.herder.group, this.rider.group);

    const tint = (color: string) =>
      new MeshBasicMaterial({ color, transparent: true, depthWrite: false });
    this.reach = new Mesh(this.plane, tint('#fff3a8'));
    this.reach.rotation.x = -Math.PI / 2;
    this.wave = new Mesh(this.ring, tint('#ffffff'));
    this.wave.rotation.x = -Math.PI / 2;
    const sun = new DirectionalLight('#fff2d6', 2.2);
    sun.position.set(-6, 12, 8);
    group.add(this.reach, this.wave, new HemisphereLight('#eaf6ff', '#a9b98a', 1.9), sun);
  }

  prepare(scene: Scene) {
    scene.background = new Color('#cfe8f2');
    scene.fog = new Fog('#cfe8f2', 24, 62);
  }

  update({ board, elapsedMs }: HerdFrame, camera: Camera, dtS: number) {
    const timeS = elapsedMs / 1000;
    for (const [index, goat] of board.goats.entries())
      this.goats[index]?.update(goat, timeS, dtS, index);
    this.bikeX += (board.bikeX - this.bikeX) * (1 - Math.exp(-dtS * 16));
    this.rider.group.position.set(this.bikeX, 0, BIKE_Z);
    this.rider.group.rotation.y +=
      (-board.steer * 0.7 - this.rider.group.rotation.y) * (1 - Math.exp(-dtS * 10));
    this.rider.animateTravel(board.steer === 0 ? 0 : 4, timeS);
    this.herder.pose('wave', timeS);

    const far = depth(HERD_FIELD.roadM);
    const near = BIKE_Z - 1;
    this.reach.position.set(this.bikeX, 0.03, (far + near) / 2);
    this.reach.scale.set(herdReachM(board.easy) * 2, near - far, 1);
    this.reach.material.opacity = herdHornReady(board) ? 0.3 : 0.12;
    const honk = board.lastHornMs === null ? 1 : (elapsedMs - board.lastHornMs) / HONK_MS;
    this.wave.visible = honk >= 0 && honk < 1;
    this.wave.position.set(this.bikeX, 0.05, BIKE_Z - 1);
    this.wave.scale.setScalar(0.4 + honk * 3.4);
    this.wave.material.opacity = Math.max(0, 0.9 * (1 - honk));

    // Màn hình dọc thì lùi máy quay ra, để hai mép đàn dê luôn nằm trong khung.
    const { aspect } = camera as PerspectiveCamera;
    const back = MathUtils.clamp(1.75 / aspect, 1, 1.8);
    // Khung hẹp không chứa hết bề ngang, nên máy quay phải đi theo xe nhiều hơn.
    const follow = this.bikeX * MathUtils.clamp(0.12 + (1.75 - aspect) * 0.45, 0.12, 0.6);
    camera.position.set(follow, 6.6 * back, 3.4 + 6.4 * back);
    camera.lookAt(follow, 0, -2.4);
  }

  dispose() {
    this.rider.dispose();
    this.herder.dispose();
    this.reach.material.dispose();
    this.wave.material.dispose();
    this.plane.dispose();
    this.cone.dispose();
    this.ring.dispose();
    this.baker.dispose();
    this.resources.dispose();
  }
}
