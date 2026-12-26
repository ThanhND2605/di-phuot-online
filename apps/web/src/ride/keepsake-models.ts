import {
  allKeepsakes,
  HERD_KEEPSAKE_ID,
  KHEN_KEEPSAKE_ID,
  THROW_CON_KEEPSAKE_ID,
  WEAVE_KEEPSAKE_ID,
} from '@phuot/content';
import { sanitizeWorn } from '@phuot/shared';
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ToonMaterial } from '../look/toon';
import type { Person } from '../people/person';

export const EMPTY_KEEPSAKES: readonly string[] = [];

// Treo cùng một quai balo, nên chung chỗ gắn và chung nhịp đung đưa.
const bagCharms: readonly string[] = [
  'moc-khoa-qua-con',
  THROW_CON_KEEPSAKE_ID,
  KHEN_KEEPSAKE_ID,
  HERD_KEEPSAKE_ID,
];

const isScarf = (id: string) => id === 'khan-tho-cam' || id === WEAVE_KEEPSAKE_ID;
/** A souvenir scarf takes the place of the everyday one. */
export const wearsScarf = (ids: readonly string[]): boolean => ids.some(isScarf);

export const cleanKeepsakes = (ids: readonly string[]) => sanitizeWorn(ids, allKeepsakes);

/** One coloured mesh per item. All GPU resources belong to this attachment set. */
export function createKeepsakeModels(ids: readonly string[]) {
  const items = new Map<string, Group>();
  const material = new ToonMaterial({ vertexColors: true, side: DoubleSide });
  const geometries: BufferGeometry[] = [];
  for (const id of cleanKeepsakes(ids)) {
    const root = new Group();
    root.name = id;
    const pieces: BufferGeometry[] = [];
    const add = (geometry: BufferGeometry, color: string, x = 0, y = 0, z = 0) => {
      const g = geometry.toNonIndexed();
      geometry.dispose();
      g.deleteAttribute('uv');
      g.translate(x, y, z);
      const c = new Color(color);
      const colors = new Float32Array(g.getAttribute('position').count * 3);
      for (let i = 0; i < colors.length; i += 3) {
        colors[i] = c.r;
        colors[i + 1] = c.g;
        colors[i + 2] = c.b;
      }
      g.setAttribute('color', new Float32BufferAttribute(colors, 3));
      pieces.push(g);
    };
    const box = (c: string, x: number, y: number, z: number, w: number, h: number, d: number) =>
      add(new BoxGeometry(w, h, d), c, x, y, z);
    if (id.startsWith('sticker-')) {
      box('#fff5df', 0, 0, 0, 0.22, 0.25, 0.012);
      if (id === 'sticker-km-0') {
        box('#ed796c', 0, 0.075, 0.009, 0.18, 0.065, 0.012);
        box('#667c83', 0, -0.045, 0.009, 0.08, 0.018, 0.012);
      } else {
        box('#d96d65', 0, 0, 0.009, 0.2, 0.23, 0.012);
        box('#ffe3a0', -0.025, 0, 0.019, 0.02, 0.18, 0.012);
        box('#ffe3a0', 0.025, 0.06, 0.019, 0.1, 0.065, 0.012);
        box('#ffe3a0', 0, -0.085, 0.019, 0.12, 0.025, 0.012);
      }
    } else if (id === 'moc-khoa-qua-con' || id === THROW_CON_KEEPSAKE_ID) {
      // Same charm shape; muted ochre palette keeps the two bag charms apart.
      const du = id === THROW_CON_KEEPSAKE_ID;
      const tether = new BoxGeometry(0.17, 0.012, 0.012);
      tether.rotateY(-0.3);
      add(tether, du ? '#d8c58f' : '#ffe3a0', -0.08, -0.03, -0.025);
      add(new TorusGeometry(0.035, 0.008, 4, 8), du ? '#d8c58f' : '#ffe3a0', 0, -0.03);
      add(new SphereGeometry(0.09, 4, 3), du ? '#c97f6b' : '#e48d9b', 0, -0.17);
      for (const [i, c] of (du
        ? ['#7fa89b', '#d8c58f', '#9c86a6']
        : ['#87c9bf', '#ffe3a0', '#be9bca']
      ).entries())
        box(c, (i - 1) * 0.045, -0.31, 0, 0.025, 0.17, 0.025);
      box(du ? '#d8c58f' : '#ffe3a0', 0, -0.09, 0, 0.012, 0.08, 0.012);
    } else if (id === KHEN_KEEPSAKE_ID) {
      // Hung from the same strap spot as the other bag charms, so it shares their tether.
      const tether = new BoxGeometry(0.17, 0.012, 0.012);
      tether.rotateY(-0.3);
      add(tether, '#d8c58f', -0.08, -0.03, -0.025);
      add(new TorusGeometry(0.035, 0.008, 4, 8), '#d8c58f', 0, -0.03);
      for (const [i, h] of [0.24, 0.29, 0.26, 0.21].entries())
        box('#d9b679', (i - 1.5) * 0.034, -0.32 + h / 2, 0, 0.024, h, 0.024);
      box('#c97f6b', 0, -0.2, 0, 0.145, 0.022, 0.034);
      const body = new SphereGeometry(0.075, 8, 5);
      body.scale(1.35, 0.75, 0.8);
      add(body, '#8a5a2c', 0, -0.31, 0);
      const mouth = new BoxGeometry(0.15, 0.024, 0.024);
      mouth.rotateZ(0.45);
      add(mouth, '#6b4522', -0.14, -0.34, 0);
    } else if (id === HERD_KEEPSAKE_ID) {
      const tether = new BoxGeometry(0.17, 0.012, 0.012);
      tether.rotateY(-0.3);
      add(tether, '#a75a24', -0.08, -0.03, -0.025);
      add(new TorusGeometry(0.035, 0.008, 4, 8), '#a75a24', 0, -0.03);
      box('#a75a24', 0, -0.1, 0, 0.03, 0.09, 0.02);
      add(new CylinderGeometry(0.055, 0.115, 0.17, 10, 1, true), '#e3a857', 0, -0.23);
      add(new SphereGeometry(0.056, 8, 4), '#e3a857', 0, -0.15);
      const lip = new TorusGeometry(0.115, 0.013, 4, 12);
      lip.rotateX(Math.PI / 2);
      add(lip, '#b97b2f', 0, -0.315);
      add(new SphereGeometry(0.034, 6, 4), '#6b4522', 0, -0.335);
    } else if (id === 'vong-tay-chi-mau') {
      for (const [i, c] of ['#e48d9b', '#ffe3a0', '#87c9bf'].entries()) {
        const ring = new TorusGeometry(0.097, 0.014, 4, 12);
        ring.rotateX(Math.PI / 2);
        add(ring, c, 0, (i - 1) * 0.026);
      }
    } else if (id === 'khan-tho-cam' || id === WEAVE_KEEPSAKE_ID) {
      const indigo = id === WEAVE_KEEPSAKE_ID;
      const cloth = indigo ? '#34477f' : '#bc9bcc';
      const stripe = indigo ? '#dce9ff' : '#ffe3a0';
      const ring = new TorusGeometry(0.22, 0.055, 4, 12);
      ring.rotateX(Math.PI / 2);
      add(ring, cloth);
      box(cloth, 0.13, -0.14, -0.22, 0.12, 0.28, 0.045);
      for (const y of [-0.07, -0.15, -0.23]) box(stripe, 0.13, y, -0.247, 0.12, 0.018, 0.012);
    } else if (id === 'non-la') {
      add(new ConeGeometry(0.61, 0.32, 16, 1, true), '#ead3a0');
      const rim = new TorusGeometry(0.61, 0.018, 4, 16);
      rim.rotateX(Math.PI / 2);
      add(rim, '#c6a576', 0, -0.16);
    } else if (id === 'hoa-cai-mu') {
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5;
        add(
          new SphereGeometry(0.065, 6, 4),
          '#ffe6ad',
          Math.cos(a) * 0.075,
          Math.sin(a) * 0.075,
          0,
        );
      }
      add(new SphereGeometry(0.045, 6, 4), '#e69b79', 0, 0, 0.04);
    }
    const geometry = mergeGeometries(pieces);
    for (const piece of pieces) piece.dispose();
    if (!geometry) continue;
    geometries.push(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    root.add(mesh);
    items.set(id, root);
  }
  return {
    items,
    animate(timeS: number, speed: number) {
      const swing = Math.sin(timeS * 3.4) * (0.06 + Math.min(Math.abs(speed), 12) * 0.009);
      for (const id of bagCharms) {
        const charm = items.get(id);
        if (charm) charm.rotation.z = swing;
      }
    },
    dispose() {
      for (const root of items.values()) {
        root.removeFromParent();
        root.clear();
      }
      for (const geometry of geometries) geometry.dispose();
      material.dispose();
      items.clear();
    },
  };
}

/** Where souvenirs hang. Their own places keep the numbers players have always seen. */
export class KeepsakeFrames {
  private readonly chest = new Group();
  private readonly neck = new Group();
  private readonly helmet = new Group();
  private readonly hair = new Group();
  private readonly hat = new Group();
  private readonly wristRiding = new Group();
  private readonly wristFree = new Group();
  private readonly tail = new Group();
  private readonly flank = new Group();

  constructor(person: Person, bike?: Group) {
    person.chest.add(this.chest, this.neck);
    this.neck.scale.setScalar(1.22);
    this.neck.position.set(0, 1.7 - 1.69 * 1.22, -0.055);
    person.head.add(this.helmet, this.hair, this.hat);
    for (const [frame, scale, up] of [
      [this.helmet, 1.14, 0.02],
      [this.hair, 1.02, 0],
      [this.hat, 1, -0.05],
    ] as const) {
      frame.scale.setScalar(scale);
      frame.position.set(0, -1.99 * scale + up, -0.04 * scale);
    }
    person.wrist.add(this.wristRiding, this.wristFree);
    this.wristFree.position.set(0, 0.39, 0);
    // The bracelet lies across a hand on the bars; this turns it back round the wrist.
    this.wristRiding.rotation.x = 0.25 - Math.PI / 2;
    this.wristRiding.position
      .set(0.07, -0.21, -0.59)
      .applyEuler(this.wristRiding.rotation)
      .negate();
    if (bike) this.mount(bike);
    this.tail.position.set(0, -0.545, 0.601);
    this.flank.scale.set(0.655, 0.8, 0.8);
    this.flank.position.set(0, 0.035, 0.27);
  }

  /** Moves the stickers over to another bike. */
  mount(bike: Group): void {
    bike.add(this.tail, this.flank);
  }

  attach(
    models: ReturnType<typeof createKeepsakeModels>,
    {
      standing = false,
      pillion = false,
      driving = false,
      hairId = '',
    }: {
      standing?: boolean;
      /** Sits behind and carries the bag. */
      pillion?: boolean;
      /** Drives with somebody behind, so there is no bag to hang things on. */
      driving?: boolean;
      hairId?: string;
    },
  ): void {
    let sticker = 0;
    for (const [id, root] of models.items) {
      root.rotation.set(0, 0, 0);
      if (id.startsWith('sticker-')) {
        // Stickers belong to a bike; whoever has none keeps them out of sight.
        const bike = this.tail.parent !== null;
        root.visible = bike && !pillion;
        (bike ? (sticker === 0 ? this.tail : this.flank) : this.chest).add(root);
        if (sticker === 0) {
          root.position.set(0, 0.97, 0.672);
          root.scale.setScalar(0.42);
        } else {
          root.position.set(sticker === 1 ? 0.247 : -0.247, 0.72, 0.34);
          root.rotation.y = sticker === 1 ? Math.PI / 2 : -Math.PI / 2;
        }
        sticker++;
      } else if (bagCharms.includes(id)) {
        this.chest.add(root);
        if (driving) root.position.set(0.36, 1.3, 0.08);
        else root.position.set(0.34, 1.55, 0.54);
      } else if (isScarf(id)) {
        this.neck.add(root);
        root.position.set(0, 1.69, 0.04);
      } else if (id === 'vong-tay-chi-mau') {
        const free = standing || pillion;
        (free ? this.wristFree : this.wristRiding).add(root);
        if (free) root.position.set(0, -0.39, 0);
        else root.position.set(0.07, -0.21, -0.59);
        if (!free) root.rotation.x = Math.PI / 2 - 0.25;
      } else if (id === 'non-la') {
        (standing ? this.hat : this.chest).add(root);
        root.scale.setScalar(standing ? 1 : 0.65);
        if (standing) root.position.set(0, 2.51, 0.04);
        else if (driving) {
          root.position.set(-0.4, 1.2, 0.2);
          root.rotation.z = Math.PI / 2;
        } else {
          root.position.set(-0.1, 1.46, 0.72);
          root.rotation.x = Math.PI / 2;
        }
      } else if (id === 'hoa-cai-mu') {
        const buns = standing && hairId === 'twin-buns';
        (standing ? this.hair : this.helmet).add(root);
        root.position.set(
          buns ? 0.49 : standing ? 0.32 : 0.37,
          buns ? 2.25 : 2.22,
          buns ? 0.31 : 0.24,
        );
        root.rotation.y = 0.65;
      }
    }
  }
}
