import { attachKeepsakes, createKeepsakeModels } from '../ride/keepsake-models';
import {
  characterColorHex,
  DEFAULT_CHARACTER_LOOK,
  type Actor,
  type CharacterLook,
} from '@phuot/shared';
import { createRiderHead } from '../ride/rider-look';
import {
  BoxGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  CylinderGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { BufferGeometry } from 'three';
import { ToonMaterial } from '../look/toon';

export type Action = Actor['keyframes'][number]['action'];
export interface StageModel {
  readonly group: Group;
  pose(action: Action, timeS: number): void;
  dispose?(): void;
}

/** Stage-owned resources: removing one NPC must not dispose geometry used by its neighbours. */
export class ActorResources {
  readonly steam = new ToonMaterial({
    color: '#fff7e9',
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  readonly digits = new MeshBasicMaterial({ color: '#b7ff98' });
  readonly bowl = new CylinderGeometry(0.26, 0.14, 0.22, 16);
  readonly disc = new CylinderGeometry(1, 1, 1, 16);
  readonly box = new BoxGeometry(1, 1, 1);
  readonly ball = new SphereGeometry(1, 12, 8);
  readonly skirt = new CylinderGeometry(0.29, 0.46, 0.48, 12);
  readonly wheel = new TorusGeometry(0.27, 0.075, 8, 16);
  readonly tile = new CylinderGeometry(0.12, 0.12, 0.48, 6, 1, true, 0, Math.PI);
  private readonly heads: ReturnType<typeof createRiderHead>[] = [];

  riderHead(look: CharacterLook) {
    const head = createRiderHead(look);
    head.setMounted(false);
    this.heads.push(head);
    return head.group;
  }

  // Heads belong to a shot; shared primitives and materials belong to the whole stage.
  clearHeads() {
    for (const head of this.heads) head.dispose();
    this.heads.length = 0;
  }

  private readonly materials = new Map<string, MeshLambertMaterial>();

  part(
    parent: Group,
    geometry: BufferGeometry,
    color: string,
    x: number,
    y: number,
    z: number,
    sx = 1,
    sy = 1,
    sz = 1,
    glow = false,
  ) {
    const key = `${color}:${glow}`;
    let material = this.materials.get(key);
    if (!material) {
      material = new ToonMaterial({
        color,
        emissive: glow ? '#ff9d42' : '#000000',
        emissiveIntensity: glow ? 1.4 : 0,
        transparent: glow,
      });
      this.materials.set(key, material);
    }
    const mesh = new Mesh(geometry, material);
    // Glowing silk is drawn after the night grade, with depth testing still enabled.
    if (glow) mesh.renderOrder = 1001;
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  dispose() {
    this.clearHeads();
    this.steam.dispose();
    this.digits.dispose();
    this.bowl.dispose();
    this.disc.dispose();
    this.box.dispose();
    this.ball.dispose();
    this.skirt.dispose();
    this.wheel.dispose();
    this.tile.dispose();
    for (const material of this.materials.values()) material.dispose();
    this.materials.clear();
  }
}

const skin = '#ffd4ac';
const cream = '#fff7df';
const dark = '#303a50';
const coral = '#ff795e';
const metal = '#b9d4df';
const yellow = '#ffe078';

export class VillagerModel implements StageModel {
  readonly group = new Group();
  private readonly body = new Group();
  private readonly arms = [new Group(), new Group()];
  private readonly elbows = [new Group(), new Group()];
  private readonly legs = [new Group(), new Group()];
  private readonly knees = [new Group(), new Group()];

  private decorations?: ReturnType<typeof createKeepsakeModels>;
  private readonly keepsakeAnchor = new Group();
  private readonly hairId: CharacterLook['hairId'];

  constructor(
    resources: ActorResources,
    look = 'hmong-indigo',
    character: CharacterLook = DEFAULT_CHARACTER_LOOK,
    keepsakes: readonly string[] = [],
  ) {
    this.hairId = character.hairId;
    const rider = look === 'rider';
    const red = look === 'dao-red';
    const plain = look === 'tay-plain' || rider;
    const cloth = rider
      ? characterColorHex(character.shirtColor)
      : red
        ? '#92566b'
        : plain
          ? '#5b707d'
          : '#58658d';
    const pants = rider ? characterColorHex(character.pantsColor) : dark;
    const trim = red ? coral : plain ? cream : '#79c7bf';
    const p = resources.part.bind(resources);
    this.group.add(this.body);
    // A 0.74 m head above a short torso echoes RiderModel, without copying specific textiles.
    p(this.body, resources.ball, cloth, 0, 1.05, 0, 0.31, 0.36, 0.23);

    if (rider) {
      const head = resources.riderHead(character);
      head.position.y = 1.65;
      this.body.add(head);
      p(this.body, resources.box, yellow, 0, 1.08, 0.29, 0.4, 0.48, 0.22);
    } else {
      p(this.body, resources.ball, skin, 0, 1.65, 0, 0.37, 0.38, 0.34);
      p(this.body, resources.ball, red ? coral : cloth, 0, 1.93, 0.03, 0.39, 0.15, 0.36);
      p(this.body, resources.box, trim, 0, 1.94, -0.32, 0.57, 0.06, 0.05);
    }
    if (red) p(this.body, resources.box, coral, 0.32, 1.64, 0.13, 0.15, 0.48, 0.12);
    if (!rider)
      for (const side of [-1, 1]) {
        p(this.body, resources.ball, dark, side * 0.13, 1.67, -0.32, 0.035, 0.045, 0.025);
      }
    p(this.body, resources.box, trim, 0, 0.89, -0.01, 0.62, 0.09, 0.48);
    if (!plain) {
      p(this.body, resources.skirt, cloth, 0, 0.69, 0);
      // Sparse pleat accents read at cutscene distance without dozens of tiny meshes.
      for (const x of [-0.27, -0.09, 0.09, 0.27]) {
        p(this.body, resources.box, trim, x, 0.56, -0.35, 0.035, 0.18, 0.045);
      }
    }
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const arm = this.arms[i]!;
      const elbow = this.elbows[i]!;
      const leg = this.legs[i]!;
      const knee = this.knees[i]!;
      this.body.add(arm, leg);
      arm.position.set(side * 0.34, 1.22, 0);
      arm.add(elbow);
      elbow.position.y = -0.25;
      p(arm, resources.box, cloth, 0, -0.12, 0, 0.18, 0.26, 0.19);
      p(elbow, resources.box, cloth, 0, -0.12, 0, 0.16, 0.25, 0.17);
      p(elbow, resources.ball, skin, 0, -0.27, 0, 0.1, 0.11, 0.1);
      leg.position.set(side * 0.18, 0.72, 0);
      leg.add(knee);
      knee.position.y = -0.3;
      p(leg, resources.box, pants, 0, -0.15, 0, 0.19, 0.3, 0.2);
      p(knee, resources.box, pants, 0, -0.15, 0, 0.18, 0.3, 0.19);
      p(knee, resources.box, cream, 0, -0.35, -0.07, 0.23, 0.14, 0.34);
    }
    if (rider) this.setKeepsakes(keepsakes);
  }

  setKeepsakes(ids: readonly string[]) {
    this.decorations?.dispose();
    this.decorations = ids.length ? createKeepsakeModels(ids) : undefined;
    if (!this.decorations) return;
    const anchor = this.keepsakeAnchor;
    anchor.position.set(0, -0.34, -0.04);
    this.body.add(anchor);
    attachKeepsakes(
      this.decorations,
      anchor,
      undefined,
      this.elbows[1]!,
      true,
      true,
      false,
      this.hairId,
    );
    const wrist = this.decorations.items.get('vong-tay-chi-mau');
    if (wrist) wrist.position.y = -0.2;
  }

  dispose() {
    this.decorations?.dispose();
  }

  pose(action: Action, timeS: number, seated = false) {
    this.decorations?.animate(timeS, 0);
    const swing = Math.sin(timeS * 7);
    this.body.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    for (let i = 0; i < 2; i++) {
      const arm = this.arms[i]!;
      const elbow = this.elbows[i]!;
      const leg = this.legs[i]!;
      const knee = this.knees[i]!;
      arm.rotation.set(0, 0, (i === 0 ? -1 : 1) * 0.08);
      elbow.rotation.set(0, 0, 0);
      leg.rotation.set(0, 0, 0);
      knee.rotation.set(0, 0, 0);
      if (action === 'walk') {
        leg.rotation.x = (i === 0 ? 1 : -1) * swing * 0.45;
        arm.rotation.x = -leg.rotation.x;
      }
      if (action === 'wave' && i === 1) {
        arm.rotation.z = 2.5 + Math.sin(timeS * 5) * 0.15;
        elbow.rotation.x = 0.3;
      }
      if (action === 'push' || action === 'hand-over' || action === 'fix') {
        arm.rotation.x = action === 'push' ? 1.25 : 0.85;
        elbow.rotation.x = action === 'fix' ? 0.35 + swing * 0.18 : 0.3;
      }
      if (action === 'eat' && i === 1) {
        arm.rotation.x = 0.6;
        elbow.rotation.x = 1.9 + Math.sin(timeS * 3) * 0.12;
      }
      if (seated || action === 'sit' || action === 'kneel' || action === 'fix') {
        leg.rotation.x = seated || action === 'sit' ? Math.PI / 2 : 0.4;
        knee.rotation.x = seated || action === 'sit' ? -Math.PI / 2 : -1.8;
      }
    }
    if (seated || action === 'sit') this.body.position.y = -0.3;
    if (action === 'kneel' || action === 'fix') this.body.position.y = -0.38;
    if (action === 'push') this.body.rotation.x = -0.15;
    if (action === 'lie') {
      this.body.rotation.x = -Math.PI / 2;
      this.body.position.y = 0.38;
    }
  }
}

export function createProp(resources: ActorResources, look = 'toolbox'): StageModel {
  const group = new Group();
  const p = resources.part.bind(resources, group);
  const box = (
    color: string,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
  ) => p(resources.box, color, x, y, z, sx, sy, sz);
  let release = () => {};
  let animate: (timeS: number) => void = () => {};
  if (look === 'fuel-pump') {
    box('#d45e45', 0, 0.65, 0, 0.7, 1.3, 0.6);
    box(cream, 0, 1.5, 0, 0.95, 0.75, 0.65);
    box(dark, 0, 1.56, -0.335, 0.85, 0.52, 0.025);
    // Seven-segment instances share one draw call; only matrices change at five Hz.
    const display = new InstancedMesh(resources.box, resources.digits, 63);
    display.frustumCulled = false;
    group.add(display);
    release = () => display.dispose();
    const matrix = new Matrix4();
    const masks = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];
    const segments = [
      [0, 1, 1],
      [1, 0.5, 0],
      [1, -0.5, 0],
      [0, -1, 1],
      [-1, -0.5, 0],
      [-1, 0.5, 0],
      [0, 0, 1],
    ];
    let tick = -1;
    animate = (timeS) => {
      const next = Math.floor(Math.min(timeS, 4) * 5);
      if (tick === next) return;
      tick = next;
      for (let digit = 0; digit < 9; digit++) {
        const row = digit < 4 ? 0 : 1;
        const column = row === 0 ? digit : digit - 4;
        const value = row === 0 ? Math.round(next * 12.5) : next * 2750;
        const number = Math.floor(value / 10 ** ((row === 0 ? 3 : 4) - column)) % 10;
        for (let seg = 0; seg < 7; seg++) {
          const [x, y, horizontal] = segments[seg]!;
          const visible = (masks[number]! & (1 << seg)) !== 0;
          matrix.makeScale(
            visible ? (horizontal ? 0.065 : 0.012) : 0,
            horizontal ? 0.012 : 0.065,
            0.008,
          );
          matrix.setPosition(
            0.3 - column * 0.14 - x! * 0.036,
            1.69 - row * 0.25 + y! * 0.075,
            -0.355,
          );
          display.setMatrixAt(digit * 7 + seg, matrix);
        }
      }
      display.instanceMatrix.needsUpdate = true;
    };
    box('#b7ff98', 0.095, 1.615, -0.355, 0.015, 0.015, 0.01);
    // L beside the decimal row, and a currency bar beside the integer row.
    box('#b7ff98', -0.32, 1.69, -0.355, 0.012, 0.11, 0.01);
    box('#b7ff98', -0.345, 1.64, -0.355, 0.06, 0.012, 0.01);
    box('#b7ff98', -0.35, 1.44, -0.355, 0.06, 0.012, 0.01);
    // Route the hose outside the standing attendant, then through the near palm to the tank.
    // All segments reuse the stage cylinder; vectors are needed only when building a shot.
    const hoseSegment = (from: number[], to: number[], color: string, radius = 0.035) => {
      const start = new Vector3(from[0], from[1], from[2]);
      const end = new Vector3(to[0], to[1], to[2]);
      const direction = end.sub(start);
      const length = direction.length();
      const middle = start.addScaledVector(direction, 0.5);
      const segment = p(
        resources.disc,
        color,
        middle.x,
        middle.y,
        middle.z,
        radius,
        length,
        radius,
      );
      segment.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
    };
    hoseSegment([0.48, 1.05, 0], [0.65, 0.3, -0.7], dark);
    hoseSegment([0.65, 0.3, -0.7], [1.5, 0.35, -1.5], dark);
    hoseSegment([1.5, 0.35, -1.5], [1.86, 0.946, -1.44], dark);
    hoseSegment([1.86, 0.946, -1.44], [2.25, 1.02, -1.05], dark, 0.055);
    hoseSegment([2.25, 1.02, -1.05], [2.35, 0.9, -0.9], metal, 0.025);
  } else if (look === 'cafe-table' || look === 'stool') {
    const table = look === 'cafe-table';
    const height = table ? 0.72 : 0.34;
    const width = table ? 1.3 : 0.55;
    box('#ad815c', 0, height - 0.045, 0, width, 0.09, table ? 0.9 : 0.5);
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        box(
          '#735144',
          x * (width / 2 - 0.09),
          height / 2 - 0.045,
          z * (table ? 0.32 : 0.16),
          0.075,
          height - 0.09,
          0.075,
        );
  } else if (['noodle-bowl', 'thang-co-pot', 'porridge-bowl', 'tea-set'].includes(look)) {
    const pot = look === 'thang-co-pot';
    const tea = look === 'tea-set';
    if (tea) {
      p(resources.ball, '#79a998', 0, 0.19, 0, 0.23, 0.2, 0.23);
      p(resources.disc, cream, 0, 0.38, 0, 0.16, 0.025, 0.16);
      p(resources.ball, '#79a998', 0, 0.42, 0, 0.045, 0.04, 0.045);
      p(resources.wheel, '#79a998', -0.22, 0.22, 0, 0.48, 0.48, 0.48);
      p(resources.disc, '#79a998', 0.24, 0.22, 0, 0.06, 0.25, 0.06).rotation.z = -0.8;
      for (const x of [-0.3, 0.3]) {
        p(resources.bowl, cream, x, 0.055, -0.28, 0.4, 0.5, 0.4);
        p(resources.disc, '#9d6436', x, 0.112, -0.28, 0.095, 0.01, 0.095);
      }
    } else {
      p(
        resources.bowl,
        pot ? dark : cream,
        0,
        pot ? 0.17 : 0.11,
        0,
        pot ? 1.65 : 1,
        pot ? 1.5 : 1,
        pot ? 1.65 : 1,
      );
      p(
        resources.disc,
        look === 'porridge-bowl' ? '#b9a086' : '#b77b42',
        0,
        pot ? 0.34 : 0.225,
        0,
        pot ? 0.41 : 0.25,
        0.015,
        pot ? 0.41 : 0.25,
      );
      if (pot)
        for (const x of [-0.48, 0.48]) p(resources.wheel, metal, x, 0.22, 0, 0.35, 0.35, 0.35);
      for (const x of [-0.12, 0, 0.12]) {
        p(
          resources.ball,
          pot ? '#735144' : '#73a961',
          x,
          pot ? 0.36 : 0.24,
          0.06,
          0.05,
          0.025,
          0.045,
        );
        if (look === 'noodle-bowl') box(cream, x, 0.24, -0.04, 0.025, 0.012, 0.18);
      }
      if (look === 'noodle-bowl')
        for (const x of [0.29, 0.34]) box('#735144', x, 0.035, 0, 0.018, 0.018, 0.58);
      if (look === 'porridge-bowl') box(metal, 0.27, 0.1, -0.06, 0.045, 0.02, 0.38);
    }
    const steam = Array.from({ length: 4 }, () => {
      const puff = new Mesh(resources.ball, resources.steam);
      group.add(puff);
      return puff;
    });
    // Shared translucent material avoids per-puff updates and owns no textures.
    animate = (timeS) => {
      for (let i = 0; i < steam.length; i++) {
        const phase = (timeS * 0.45 + i / steam.length) % 1;
        const puff = steam[i]!;
        puff.position.set(
          Math.sin(timeS * 1.6 + i * 2) * 0.09,
          0.3 + phase * 0.65,
          Math.cos(i * 2) * 0.08,
        );
        const size = Math.sin(phase * Math.PI) * 0.1;
        puff.scale.set(size, size * 1.7, size);
      }
    };
  } else if (look === 'bike') {
    for (const z of [-0.67, 0.67]) p(resources.wheel, dark, 0, 0.35, z).rotation.y = Math.PI / 2;
    box(coral, 0, 0.7, 0, 0.45, 0.4, 1.15);
    box(dark, 0, 0.96, 0.25, 0.46, 0.12, 0.7);
    box(metal, 0, 0.72, -0.66, 0.12, 0.8, 0.12);
    box(dark, 0, 1.2, -0.66, 0.9, 0.08, 0.12);
    p(resources.ball, cream, 0, 0.96, -0.8, 0.18, 0.16, 0.1);
  } else if (look === 'sleeping-mat') {
    box('#c8a76d', 0, 0.025, 0, 1, 0.05, 2);
    for (let i = -9; i <= 9; i++) box('#dfc58e', 0, 0.052, i * 0.1, 0.94, 0.008, 0.024);
    for (const x of [-0.47, 0.47]) box('#92566b', x, 0.055, 0, 0.045, 0.012, 2);
    p(resources.ball, cream, 0, 0.12, -0.72, 0.32, 0.09, 0.18);
  } else if (look === 'lantern') {
    box('#ad815c', 0.24, 0.8, 0, 0.07, 1.6, 0.07);
    box('#ad815c', 0.09, 1.58, 0, 0.38, 0.06, 0.07);
    box(dark, -0.05, 1.48, 0, 0.02, 0.18, 0.02);
    p(resources.ball, '#d94d43', -0.05, 1.25, 0, 0.175, 0.2, 0.175, true);
    for (const y of [1.06, 1.44]) box(yellow, -0.05, y, 0, 0.19, 0.04, 0.19);
    box(coral, -0.05, 0.97, 0, 0.035, 0.16, 0.035);
  } else if (look === 'house-front') {
    // Local forward is -Z, matching the bike and geographic frame adapter.
    box('#c6a077', 0, 1.15, 0.3, 3.8, 2.3, 0.32);
    box('#735144', 0, 0.93, 0.12, 1.05, 1.86, 0.09);
    for (const x of [-0.4, -0.2, 0, 0.2, 0.4]) box('#91634b', x, 0.93, 0.06, 0.025, 1.8, 0.035);
    box('#d8ba92', 0, 0.08, -0.42, 4, 0.16, 1.4);
    for (const x of [-1.7, 1.7]) box('#91634b', x, 1.18, -0.86, 0.12, 2.2, 0.12);
    for (const side of [-1, 1]) {
      const roof = box('#796b69', 0, 2.61, side * 0.53, 4.1, 0.1, 1.28);
      roof.rotation.x = side * 0.48;
      // Alternating convex/concave half-cylinders suggest âm dương clay tiles.
      for (let col = -9; col <= 9; col++) {
        for (let row = 0; row < 3; row++) {
          const z = side * (0.18 + row * 0.36);
          const tile = p(
            resources.tile,
            col % 2 ? '#887975' : '#a28a7b',
            col * 0.21,
            2.96 - Math.abs(z) * 0.52,
            z,
            1,
            1,
            1,
          );
          tile.rotation.set(Math.PI / 2 + side * 0.48, col % 2 ? Math.PI : 0, 0);
        }
      }
    }
  } else if (look === 'corn-cob') {
    // Anchor at the bamboo grip so timeline positions coincide with the actors' palms.
    const cob = new Group();
    group.add(cob);
    cob.rotation.x = -0.9;
    const kernel = resources.part.bind(resources, cob);
    kernel(resources.box, '#ad815c', 0, 0, 0, 0.014, 0.08, 0.014);
    kernel(resources.ball, yellow, 0, 0.15, 0, 0.035, 0.11, 0.035);
    // Shared primitive geometry and cached colours keep the small roasted kernels inexpensive.
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 8; col++) {
        const angle = (col * Math.PI) / 4;
        const radius = row === 0 || row === 6 ? 0.023 : 0.032;
        kernel(
          resources.ball,
          (row * 3 + col) % 9 === 0 ? '#735144' : yellow,
          Math.cos(angle) * radius,
          0.06 + row * 0.03,
          Math.sin(angle) * radius,
          0.012,
          0.014,
          0.012,
        );
      }
    }
  } else if (look === 'corn-grill') {
    box(dark, 0, 0.65, 0, 0.95, 0.2, 0.6);
    for (const x of [-0.38, 0.38])
      for (const z of [-0.2, 0.2]) box(metal, x, 0.3, z, 0.07, 0.6, 0.07);
    for (let i = -2; i <= 2; i++) box(metal, i * 0.18, 0.77, 0, 0.025, 0.025, 0.55);
    for (const x of [-0.25, 0, 0.25]) {
      p(resources.ball, yellow, x, 0.85, 0, 0.09, 0.08, 0.22);
      box('#ad815c', x, 0.85, 0.25, 0.025, 0.025, 0.2);
    }
  } else if (look === 'tow-cart') {
    box('#b99a7f', 0, 0.46, 0, 1.05, 0.15, 1.45);
    for (const x of [-0.57, 0.57]) {
      p(resources.wheel, dark, x, 0.34, 0.3).rotation.y = Math.PI / 2;
      box(metal, x, 0.6, -0.9, 0.06, 0.06, 1.5);
      box('#b99a7f', x, 0.65, 0.1, 0.08, 0.3, 1.25);
    }
  } else {
    const aid = look === 'first-aid-kit';
    box(aid ? cream : '#79c7bf', 0, 0.22, 0, 0.6, 0.4, 0.32);
    box(dark, 0, 0.46, 0, 0.26, 0.06, 0.07);
    for (const x of [-0.1, 0.1]) box(dark, x, 0.42, 0, 0.05, 0.1, 0.07);
    if (aid) {
      box(coral, 0, 0.22, -0.17, 0.22, 0.06, 0.025);
      box(coral, 0, 0.22, -0.17, 0.06, 0.22, 0.025);
    } else box(yellow, 0, 0.3, -0.17, 0.1, 0.1, 0.025);
  }
  return {
    group,
    dispose: () => release(),
    pose(_action, timeS) {
      animate(timeS);
    },
  };
}
