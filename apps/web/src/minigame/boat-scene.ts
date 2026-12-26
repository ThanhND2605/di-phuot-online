import {
  Color,
  DirectionalLight,
  DodecahedronGeometry,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Euler,
  Vector3,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import {
  BOAT_RIVER,
  boatDistanceM,
  boatToleranceM,
  nextRandom,
  type BoatGate,
  type BoatState,
  type CharacterLook,
} from '@phuot/shared';
import { ActorResources, VillagerModel } from '../cutscene/actor-models';
import type { MiniSceneModel } from './MiniScene';
import { PAINT } from '../look/paint';
import { ToonMaterial } from '../look/toon';
import { VILLAGE } from '../look/village';

export interface BoatFrame {
  board: BoatState;
  elapsedMs: number;
}

const PHOTO_SIZE = { width: 1280, height: 800 };
// Nửa bề ngang thuyền: đá đặt ngoài khoảng này để hình và luật khớp nhau, chạm đá là thấy chạm.
const HULL_HALF_M = 0.5;
const START_M = -45;
const END_M = BOAT_RIVER.finishM + 110;

interface Placed {
  position: Vector3;
  scale: Vector3;
  color: string;
}

/** Đá hai bên khe nước của mỗi cửa; khe trống rộng đúng bằng dung sai của luật. */
function gateRocks(gates: readonly BoatGate[], easy: boolean, roll: () => number): Placed[] {
  const rocks: Placed[] = [];
  const clear = boatToleranceM(easy) + HULL_HALF_M;
  for (const gate of gates) {
    for (const side of [-1, 1]) {
      let edge = gate.gapX + side * clear;
      while (side * edge < BOAT_RIVER.halfWidthM + 0.6) {
        const radius = 0.5 + roll() * 0.4;
        rocks.push({
          position: new Vector3(edge + side * radius, 0.05, -gate.distM + (roll() - 0.5) * 0.8),
          scale: new Vector3(radius, 0.5 + roll() * 0.7, radius),
          color: [VILLAGE.stone, VILLAGE.stoneDark, VILLAGE.stoneLight][Math.floor(roll() * 3)]!,
        });
        edge += side * radius * 1.7;
      }
    }
  }
  return rocks;
}

function canyon(roll: () => number): { walls: Placed[]; bushes: Placed[]; ripples: Placed[] } {
  const walls: Placed[] = [];
  const bushes: Placed[] = [];
  const ripples: Placed[] = [];
  for (let along = START_M; along < END_M; along += 5) {
    for (const side of [-1, 1]) {
      const low = 7 + roll() * 9;
      walls.push({
        position: new Vector3(side * (9.4 + roll() * 1.4), low * 0.35, -along + roll() * 3),
        scale: new Vector3(3.2 + roll(), low, 3.6 + roll()),
        color: [VILLAGE.rock, VILLAGE.rockLight, '#9a97b0'][Math.floor(roll() * 3)]!,
      });
      const high = 20 + roll() * 18;
      walls.push({
        position: new Vector3(side * (17 + roll() * 4), high * 0.4, -along + roll() * 4),
        scale: new Vector3(6 + roll() * 2, high, 5.5 + roll() * 2),
        color: ['#9aa6d2', '#8b98ca', '#aab4da'][Math.floor(roll() * 3)]!,
      });
      for (let i = 0; i < 2; i++) {
        const size = 0.5 + roll() * 0.7;
        bushes.push({
          position: new Vector3(
            side * (6.3 + roll() * 1.2),
            0.3 + roll() * 1.6,
            -along - roll() * 5,
          ),
          scale: new Vector3(size, size * 0.8, size),
          color: ['#6fa35a', '#8db95f', VILLAGE.pine][Math.floor(roll() * 3)]!,
        });
      }
    }
    for (let i = 0; i < 3; i++)
      ripples.push({
        position: new Vector3((roll() * 2 - 1) * 5, 0.03, -along - roll() * 5),
        scale: new Vector3(0.6 + roll() * 1.3, 0.07, 1),
        color: '#ffffff',
      });
  }
  return { walls, bushes, ripples };
}

export class BoatScene implements MiniSceneModel<BoatFrame> {
  readonly group = new Group();
  private readonly resources = new ActorResources();
  private readonly stone = new DodecahedronGeometry(1, 0);
  private readonly plane = new PlaneGeometry(1, 1);
  private readonly solid = new ToonMaterial({ flatShading: true });
  private readonly foam = new MeshBasicMaterial({
    color: '#dff7ef',
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
  });
  private readonly guide = new MeshBasicMaterial({
    color: '#ffd23f',
    transparent: true,
    opacity: 0.75,
    // Màu phải đúng là vàng như lời hướng dẫn, không để tông ảnh pha với nước.
    toneMapped: false,
    depthWrite: false,
  });
  private readonly instanced: InstancedMesh[] = [];
  private readonly boat = new Group();
  private readonly paddle = new Group();
  private readonly guides: Mesh[] = [];
  private readonly player: VillagerModel;
  private readonly boatman: VillagerModel;
  private x = 0;
  private timeS = 0;

  constructor(
    gates: readonly BoatGate[],
    easy: boolean,
    look: CharacterLook,
    keepsakes: readonly string[],
  ) {
    const { resources: r, group, boat } = this;
    // Hẻm vực cố định cho mọi ván: đây là cảnh thật, chỉ đá trong lòng sông đổi theo đề.
    let seed = 20261225;
    const roll = () => {
      const next = nextRandom(seed);
      seed = next.seed;
      return next.value;
    };
    const { walls, bushes, ripples } = canyon(roll);
    this.place(this.stone, this.solid, walls, true);
    this.place(this.stone, this.solid, bushes, true);
    this.place(this.stone, this.solid, gateRocks(gates, easy, roll), true);
    this.place(this.plane, this.foam, ripples, false);
    const length = END_M - START_M + 60;
    const water = r.part(group, this.plane, '#2ba99a', 0, 0, -(END_M + START_M) / 2, 15, length, 1);
    water.rotation.x = -Math.PI / 2;

    // Hai dải vàng chỉ khe nước sắp tới; chữ trên bảng nói cùng một điều.
    for (let i = 0; i < 2; i++) {
      const strip = new Mesh(this.plane, this.guide);
      strip.rotation.x = -Math.PI / 2;
      strip.scale.set(boatToleranceM(easy) * 2, i === 0 ? 5 : 2.4, 1);
      this.guides.push(strip);
      group.add(strip);
    }

    const wood = '#a8683a';
    r.part(boat, r.ball, wood, 0, 0.2, 0, HULL_HALF_M, 0.34, 1.95);
    r.part(boat, r.box, '#d9a35c', 0, 0.42, 0, 0.66, 0.06, 2.5);
    for (const side of [-1, 1])
      r.part(boat, r.box, PAINT.wood, side * 0.4, 0.5, 0, 0.09, 0.16, 2.5);
    for (const z of [-0.55, 0.85]) r.part(boat, r.box, PAINT.wood, 0, 0.56, z, 0.72, 0.08, 0.28);
    r.part(boat, r.box, PAINT.red, 0, 0.62, -1.75, 0.1, 0.34, 0.1);
    this.player = new VillagerModel(r, 'rider', look, keepsakes);
    this.player.group.position.set(0, 0.2, -0.45);
    this.player.group.scale.setScalar(0.78);
    this.boatman = new VillagerModel(r, 'tay-plain');
    this.boatman.group.position.set(0, 0.2, 0.95);
    this.boatman.group.scale.setScalar(0.74);
    r.part(this.paddle, r.box, '#d9a35c', 0, -0.1, 0, 0.06, 1.5, 0.06);
    r.part(this.paddle, r.box, '#e4573d', 0, -0.85, 0, 0.2, 0.42, 0.05);
    this.paddle.position.set(0.5, 1.05, -0.8);
    boat.add(this.player.group, this.boatman.group, this.paddle);
    const sun = new DirectionalLight('#fff0d0', 2.3);
    sun.position.set(6, 16, 9);
    group.add(boat, new HemisphereLight('#eef4ff', '#8a94a8', 1.9), sun);
  }

  private place(
    geometry: DodecahedronGeometry | PlaneGeometry,
    material: MeshLambertMaterial | MeshBasicMaterial,
    items: readonly Placed[],
    upright: boolean,
  ) {
    const mesh = new InstancedMesh(geometry, material, items.length);
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const color = new Color();
    for (const [index, item] of items.entries()) {
      // Góc theo thứ tự đủ để các khối đá giống nhau không lộ ra là cùng một mẫu.
      turn.setFromEuler(upright ? new Euler(0, index * 1.7, 0) : new Euler(-Math.PI / 2, 0, 0));
      mesh.setMatrixAt(index, matrix.compose(item.position, turn, item.scale));
      if (upright) mesh.setColorAt(index, color.set(item.color));
    }
    this.instanced.push(mesh);
    this.group.add(mesh);
  }

  prepare(scene: Scene) {
    scene.background = new Color('#c3dbf0');
    scene.fog = new Fog('#c3dbf0', 28, 105);
  }

  update({ board, elapsedMs }: BoatFrame, camera: Camera, dtS: number) {
    this.timeS = elapsedMs / 1000;
    // Quãng đường tính theo giờ thật để thuyền trôi mượt, không giật theo bước luật.
    const distM = Math.min(
      BOAT_RIVER.finishM,
      boatDistanceM({ ...board, timeMs: Math.max(board.timeMs, elapsedMs) }),
    );
    this.x += (board.x - this.x) * (1 - Math.exp(-dtS * 14));
    const passed = board.passes.length;
    const last = board.gates[passed - 1];
    const bumped =
      board.passes.at(-1) === 'bump' && last ? Math.max(0, 1 - (distM - last.distM) / 5) : 0;
    this.boat.position.set(this.x, Math.sin(this.timeS * 1.9) * 0.04, -distM);
    this.boat.rotation.set(
      Math.sin(this.timeS * 1.4) * 0.02,
      -board.vx * 0.11,
      -board.vx * 0.035 + Math.sin(this.timeS * 20) * 0.13 * bumped,
    );
    this.player.pose('sit', this.timeS, true);
    this.boatman.pose('sit', this.timeS, true);
    const side = board.steer === 0 ? Math.sign(this.paddle.position.x) : -board.steer;
    this.paddle.position.x = side * 0.5;
    const stroke = Math.sin(this.timeS * (board.steer === 0 ? 1.6 : 6));
    this.paddle.rotation.set(stroke * 0.45, 0, side * 0.25);
    for (const [index, strip] of this.guides.entries()) {
      const gate = board.gates[passed + index];
      strip.visible = gate !== undefined;
      if (gate) strip.position.set(gate.gapX, 0.04, -gate.distM);
    }
    const back = MathUtils.clamp(1.6 / (camera as PerspectiveCamera).aspect, 1, 1.5);
    camera.position.set(this.x * 0.5, 3.5 * back, -distM + 6.2 * back);
    camera.lookAt(this.x * 0.7, 0.4, -distM - 7);
  }

  photo(gl: WebGLRenderer, scene: Scene): HTMLCanvasElement {
    const { width, height } = PHOTO_SIZE;
    const camera = new PerspectiveCamera(46, width / height, 0.1, 220);
    const { x, z } = this.boat.position;
    this.boat.rotation.set(0, 0.25, 0);
    this.player.pose('wave', this.timeS, true);
    this.boatman.pose('wave', this.timeS, true);
    for (const strip of this.guides) strip.visible = false;
    // Mái chèo sang phía khuất, kẻo che mặt người trong ảnh.
    this.paddle.position.x = -0.5;
    this.paddle.rotation.set(0, 0, -0.25);
    // Nhìn ngược dòng từ trước mũi thuyền: người và thuyền ở gần, hai vách vực dựng phía sau.
    camera.position.set(MathUtils.clamp(x + 2.3, -4, 4), 2.3, z - 6.6);
    camera.lookAt(x, 1.5, z + 2);
    const ratio = gl.getPixelRatio();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Photo canvas unavailable');
    const { clientWidth, clientHeight } = gl.domElement;
    try {
      // Khung trò chơi nhỏ, nên vẽ riêng một khung lớn cho ảnh khỏi mờ.
      gl.setPixelRatio(1);
      gl.setSize(width, height, false);
      gl.render(scene, camera);
      // Chép ngay trong cùng nhịp: bộ đệm WebGL có thể bị xoá sau đó.
      context.drawImage(gl.domElement, 0, 0, width, height);
    } finally {
      gl.setPixelRatio(ratio);
      gl.setSize(clientWidth, clientHeight, false);
    }
    return canvas;
  }

  dispose() {
    this.player.dispose();
    this.boatman.dispose();
    for (const mesh of this.instanced) mesh.dispose();
    this.stone.dispose();
    this.plane.dispose();
    this.solid.dispose();
    this.foam.dispose();
    this.guide.dispose();
    this.resources.dispose();
  }
}
