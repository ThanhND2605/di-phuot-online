import {
  Color,
  ConeGeometry,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  Vector3,
  type BufferGeometry,
  type Camera,
  type Material,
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
import { PAINT } from '../look/paint';
import { toonUniforms } from '../look/toon';
import { VILLAGE } from '../look/village';
import { isBikeKind } from '../ride/bike-model';
import { RiderModel } from '../ride/RiderModel';
import { goat as goatShape } from '../world/crowd-animals';
import { LifeBatch, LifeMaterials, restPose } from '../world/life-rig';
import { createSceneryModel, type SceneryModel } from '../world/scenery-models';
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
const coats = ['#fff4e4', '#a5714c', '#eccfa2', '#5d4c4a'] as const;

/** Một con dê: vị trí, dáng và dấu chấm than. Thân dê vẽ chung một lượt trong LifeBatch. */
class GoatModel {
  readonly group = new Group();
  readonly cloth: Color;
  readonly pose = restPose();
  /** Con đầu đàn đeo lục lạc: chính là món quà của người chăn dê. */
  readonly option: 1 | 2;
  private readonly alarm = new Group();
  private readonly gather: number;
  private riseM = 0;

  constructor(resources: ActorResources, baker: Baker, index: number) {
    this.cloth = new Color(coats[index % coats.length]);
    this.option = index === 0 ? 1 : 2;
    this.gather = (index % 3) * 0.7;
    this.group.add(this.alarm);
    this.group.scale.setScalar(index % 4 === 3 ? 0.95 : 1.25);
    const p = resources.part.bind(resources);
    p(this.alarm, resources.box, '#e4573d', 0, 1.78, 0, 0.13, 0.36, 0.13);
    p(this.alarm, resources.box, '#e4573d', 0, 1.48, 0, 0.13, 0.13, 0.13);
    this.alarm.visible = false;
    baker.bake(this.alarm);
  }

  draw(batch: LifeBatch) {
    const { group } = this;
    group.position.y = this.riseM;
    group.updateMatrix();
    batch.add(group.matrix, this.pose, this.option, this.cloth, this.cloth);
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
    this.pose.legA = Math.sin(phase) * stride;
    this.pose.legB = -this.pose.legA;
    this.riseM = moving ? Math.abs(Math.sin(phase)) * 0.13 : 0;
    // Dê gặm cỏ thì cúi đầu từng lúc; dê chạy thì ngẩng.
    const grazing = !moving && Math.sin(timeS * 0.9 + index * 1.7) > -0.2;
    this.pose.headPitch += ((grazing ? -1.15 : 0) - this.pose.headPitch) * (1 - Math.exp(-dtS * 6));
    this.alarm.visible = mode === 'startled';
  }
}

export class HerdScene implements MiniSceneModel<HerdFrame> {
  readonly group = new Group();
  private readonly resources = new ActorResources();
  private readonly baker = new Baker();
  private readonly goats: GoatModel[];
  private readonly coat = new LifeMaterials();
  private readonly flock: LifeBatch;
  private readonly rider: RiderModel;
  private readonly herder: VillagerModel;
  private readonly plane = new PlaneGeometry(1, 1);
  private readonly cone = new ConeGeometry(1, 1, 7);
  private readonly ring = new RingGeometry(0.86, 1, 40);
  private readonly reach: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly wave: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly planted: InstancedMesh<BufferGeometry, Material>[] = [];
  private bikeX = 0;

  constructor(count: number, look: CharacterLook, keepsakes: readonly string[], bikeId = 'wave') {
    const { resources: r, group } = this;
    const flat = (color: string, z: number, length: number, y: number) => {
      const mesh = r.part(group, this.plane, color, 0, y, z, 90, length, 1);
      mesh.rotation.x = -Math.PI / 2;
    };
    flat('#a9b46e', -20, 70, -0.02);
    flat('#b5a377', depth(HERD_FIELD.roadM / 2), 10.4, -0.01);
    flat('#6d6c80', depth(HERD_FIELD.roadM / 2), 8, 0);
    // Mặt đường kẻ vạch như ngoài đường thật: hai mép trắng, tim đường vàng đứt quãng.
    for (const y of [0.85, 9.15]) {
      flat(VILLAGE.stoneLight, depth(y), 0.36, 0.01);
      flat(PAINT.cream, depth(y + (y < 5 ? 0.55 : -0.55)), 0.14, 0.012);
    }
    for (let x = -15; x <= 15; x += 3)
      r.part(group, r.box, PAINT.saffron, x, 0.01, depth(5), 1.5, 0.02, 0.16);
    // Cọc tiêu trắng đỏ bên kia đường cho ra dáng đường đèo.
    for (let x = -13.5; x <= 13.5; x += 4.5) {
      r.part(group, r.box, PAINT.cream, x, 0.35, depth(9.8), 0.18, 0.7, 0.18);
      r.part(group, r.box, PAINT.red, x, 0.66, depth(9.8), 0.2, 0.2, 0.2);
    }
    for (const [x, z, w, h, color] of [
      [-19, -27, 8, 15, '#7f8dc0'],
      [-9, -33, 7, 19, '#97a4cf'],
      [1, -30, 6, 13, '#8795c6'],
      [9, -34, 8, 21, '#97a4cf'],
      [19, -27, 8, 14, '#7f8dc0'],
    ] as const)
      r.part(group, this.cone, color, x, h / 2 - 0.5, z, w, h, w);
    // Tới đây nhóm chỉ có cảnh tĩnh, gộp hết vào một mesh.
    this.baker.bake(group);
    this.plant('tree', [
      [-9.6, -11.8, 0.62],
      [-6.4, -14.6, 0.7],
      [-12.6, -14.2, 0.8],
      [2.6, -16.4, 0.66],
      [12.4, -12.2, 0.72],
      [15.6, -15, 0.8],
    ]);
    this.plant('shrub', [
      [-3.4, -11.4, 0.7],
      [9.6, -10.8, 0.62],
      [-14.8, -10.6, 0.66],
    ]);
    this.plant('house', [[-1.4, -17.5, 0.8]]);
    this.goats = Array.from({ length: count }, (_, index) => new GoatModel(r, this.baker, index));
    for (const goat of this.goats) group.add(goat.group);
    this.flock = new LifeBatch(goatShape(), this.coat, count, false);
    group.add(this.flock.mesh);
    this.herder = new VillagerModel(r, 'hmong-indigo');
    this.herder.group.position.set(6.6, 0, -9.6);
    this.herder.group.rotation.y = Math.PI - 0.5;
    this.rider = new RiderModel(undefined, look, isBikeKind(bikeId) ? { bikeKind: bikeId } : {});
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
    group.add(this.reach, this.wave, new HemisphereLight('#eef4ff', '#a9ab9c', 1.9), sun);
  }

  /** Cây và nhà lấy nguyên từ cảnh ven đường, để trò chơi trông như ở ngay chỗ vừa dừng xe. */
  private plant(
    kind: SceneryModel,
    spots: readonly (readonly [x: number, z: number, size: number])[],
  ) {
    const { geometry, material } = createSceneryModel(kind);
    const mesh = new InstancedMesh(geometry, material, spots.length);
    const matrix = new Matrix4();
    for (const [index, [x, z, size]] of spots.entries())
      mesh.setMatrixAt(
        index,
        matrix
          .makeRotationY(index * 1.9 + 0.3)
          .scale(new Vector3(size, size, size))
          .setPosition(x, 0, z),
      );
    this.planted.push(mesh);
    this.group.add(mesh);
  }

  prepare(scene: Scene) {
    scene.background = new Color('#c3dbf0');
    scene.fog = new Fog('#c3dbf0', 24, 62);
  }

  update({ board, elapsedMs }: HerdFrame, camera: Camera, dtS: number) {
    const timeS = elapsedMs / 1000;
    // The road behind the game stands still, so its wind has to be kept going here.
    toonUniforms.uTime.value += dtS;
    this.flock.begin();
    for (const [index, goat] of board.goats.entries()) {
      const model = this.goats[index];
      model?.update(goat, timeS, dtS, index);
      model?.draw(this.flock);
    }
    this.flock.end();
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
    for (const mesh of this.planted) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    this.flock.dispose();
    this.coat.dispose();
    this.reach.material.dispose();
    this.wave.material.dispose();
    this.plane.dispose();
    this.cone.dispose();
    this.ring.dispose();
    this.baker.dispose();
    this.resources.dispose();
  }
}
