import {
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  PlaneGeometry,
  Shape,
  Vector3,
} from 'three';
import { seeded } from '../look/seeded';
import {
  between,
  creased,
  ellipsoid,
  loft,
  place,
  plate,
  roundedBox,
  Sculpt,
  vec,
} from '../look/shapes';

const CREAM = '#FFF6E3';
const RED = '#D8402F';
const YELLOW = '#FFC53D';
const PAPER = '#FFFAEF';
const CONCRETE = '#C3C0CC';
const EARTH = '#9C9A6C';
const GRASS = '#8FB26B';
const GRASS_DARK = '#6F9655';

/** Marker post: cream body, red cap, a yellow reflector for each direction. Origin at the ground line. */
export function createPostGeometry(): BufferGeometry {
  const sculpt = new Sculpt();
  const section = (y: number, r: number, bevel = 0.035) =>
    [
      [r, -r + bevel],
      [r, r - bevel],
      [r - bevel, r],
      [-r + bevel, r],
      [-r, r - bevel],
      [-r, -r + bevel],
      [-r + bevel, -r],
      [r - bevel, -r],
    ].map(([x, z]) => vec(x!, y, z!));
  // Deep foot: beside a drop the ground can lie well below the road.
  sculpt.add(
    creased(
      loft([section(-0.65, 0.1), section(0.55, 0.1)], { capStart: false, capEnd: false }),
      30,
    ),
    CREAM,
  );
  sculpt.add(
    creased(
      loft(
        [
          section(0.545, 0.1),
          section(0.555, 0.108),
          section(0.745, 0.108),
          section(0.782, 0.078, 0.02),
        ],
        { capStart: false },
      ),
      30,
    ),
    RED,
  );
  for (const side of [1, -1])
    sculpt.add(
      place(new PlaneGeometry(0.085, 0.085), {
        at: [0, 0.655, side * 0.1095],
        turn: [0, side < 0 ? Math.PI : 0, Math.PI / 4],
      }),
      YELLOW,
      { glow: 0.5 },
    );
  return sculpt.build();
}

export const STONE = {
  widthM: 0.9,
  heightM: 1.4,
  depthM: 0.34,
  capM: 1.4 * (1 - 56 / 150),
} as const;

/** Kilometre stone without its writing: both faces carry the text of createStoneLabelGeometry. */
export function createStoneGeometry(): BufferGeometry {
  const { widthM, heightM, depthM, capM } = STONE;
  const sculpt = new Sculpt();
  const half = widthM / 2;
  const body = new Shape();
  body.moveTo(-half, 0);
  body.lineTo(half, 0);
  body.lineTo(half, capM);
  body.lineTo(-half, capM);
  body.lineTo(-half, 0);
  sculpt.add(plate(body, depthM, 0.04, { steps: 3 }), PAPER);
  const cap = new Shape();
  const r = half + 0.012;
  cap.moveTo(-r, capM);
  cap.lineTo(r, capM);
  for (let i = 0; i <= 24; i++) {
    const angle = (i / 24) * Math.PI;
    const [c, s] = [Math.cos(angle), Math.max(0, Math.sin(angle))];
    cap.lineTo(
      r * Math.sign(c) * Math.abs(c) ** 0.86,
      capM + 0.05 + (heightM - capM - 0.05) * s ** 0.86,
    );
  }
  cap.lineTo(-r, capM);
  sculpt.add(plate(cap, depthM + 0.03, 0.04, { steps: 3 }), RED);
  sculpt.add(
    place(roundedBox(widthM + 0.26, 0.2, depthM + 0.26, 0.05, 2), { at: [0, 0.02, 0] }),
    CONCRETE,
  );
  sculpt.add(place(ellipsoid(1.3, 0.5, 0.95, 22, 8), { at: [0, -0.41, 0] }), EARTH);
  const random = seeded(11);
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + random() * 0.3;
    const reach = 0.78 + random() * 0.2;
    addBlades(sculpt, random, 0.24, [GRASS, GRASS_DARK], {
      at: vec(Math.cos(angle) * reach, -0.03, Math.sin(angle) * reach * 0.72),
      count: 4,
    });
  }
  return sculpt.build();
}

/** Writing areas in metres on one atlas: [x, y, width, height] from its top left corner. */
export const STONE_LABEL = {
  bodyWidthM: widthOf(0.02),
  bodyHeightM: STONE.capM - 0.1,
  /** Height of the lower edge of the writing above the foot of the stone. */
  bodyFromM: 0.1,
  capWidthM: 0.64,
  capHeightM: 0.32,
  atlasWidthM: widthOf(0.02) * 2 + 0.64,
  atlasHeightM: STONE.capM - 0.1,
} as const;
function widthOf(margin: number): number {
  return STONE.widthM - margin;
}

/** Four flat panels just in front of the stone, all reading from one picture. */
export function createStoneLabelGeometry(): BufferGeometry {
  const label = STONE_LABEL;
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const panel = (
    side: 1 | -1,
    [width, height]: readonly [number, number],
    bottomM: number,
    depthM: number,
    leftM: number,
  ) => {
    const base = position.length / 3;
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const) {
      position.push(side * (u - 0.5) * width, bottomM + v * height, side * depthM);
      normal.push(0, 0, side);
      uv.push((leftM + u * width) / label.atlasWidthM, 1 - ((1 - v) * height) / label.atlasHeightM);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const body = [label.bodyWidthM - 0.06, label.bodyHeightM - 0.06] as const;
  const cap = [label.capWidthM, label.capHeightM] as const;
  for (const side of [1, -1] as const) {
    // The bevel takes 4 cm off every edge, so the panels stay on the flat part.
    panel(
      side,
      body,
      label.bodyFromM + 0.02,
      STONE.depthM / 2 + 0.003,
      side > 0 ? 0.03 : 0.03 + label.bodyWidthM,
    );
    panel(side, cap, STONE.capM + 0.06, STONE.depthM / 2 + 0.018, label.bodyWidthM * 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

/** Leaves of three triangles whose normals point up, so a tuft is lit like the ground it grows on. */
function addBlades(
  sculpt: Sculpt,
  random: () => number,
  height: number,
  [light, dark]: readonly [string, string],
  { at = new Vector3(), count = 5 }: { at?: Vector3; count?: number } = {},
): void {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * 2 * Math.PI + random();
    const tall = height * (0.7 + random() * 0.5);
    const wide = 0.034;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const point = (out: number, across: number, y: number) => [
      at.x + c * out - s * across,
      at.y + y,
      at.z + s * out + c * across,
    ];
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute(
        [
          ...point(0.02, wide, 0),
          ...point(0.02, -wide, 0),
          ...point(0.07, wide * 0.8, tall * 0.6),
          ...point(0.07, -wide * 0.8, tall * 0.6),
          ...point(0.17, 0, tall),
        ],
        3,
      ),
    );
    geometry.setAttribute(
      'normal',
      new Float32BufferAttribute(
        Array.from({ length: 5 }, () =>
          new Vector3(0.35 * c, 0.9, 0.35 * s).normalize().toArray(),
        ).flat(),
        3,
      ),
    );
    geometry.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    sculpt.add(geometry, i % 2 ? light : dark);
  }
}

/** What the plant shader does with a vertex. */
export const ACCENT = { rock: -1, leaf: 0, petal: 1 } as const;
function withAccent(sculpt: Sculpt, accentAt: (vertex: number) => number): BufferGeometry {
  const geometry = sculpt.build();
  const { count } = geometry.getAttribute('position');
  geometry.setAttribute(
    'accent',
    new Float32BufferAttribute(
      Array.from({ length: count }, (_, i) => accentAt(i)),
      1,
    ),
  );
  return geometry;
}
// Leaves carry only light and dark; the season gives the green.
const LEAF_TONES = ['#ffffff', '#c7d7ca'] as const;

export function createGrassGeometry(): BufferGeometry {
  const sculpt = new Sculpt();
  addBlades(sculpt, seeded(3), 0.26, LEAF_TONES);
  return withAccent(sculpt, () => ACCENT.leaf);
}

export function createWildflowerGeometry(): BufferGeometry {
  const sculpt = new Sculpt();
  const random = seeded(8);
  addBlades(sculpt, random, 0.26, LEAF_TONES, { count: 3 });
  const heads: Vector3[] = [];
  for (let i = 0; i < 3; i++) {
    const angle = random() * 2 * Math.PI;
    const head = vec(Math.cos(angle) * 0.1, 0.3 * (1 + 0.35 * random()), Math.sin(angle) * 0.1);
    const stem = new CylinderGeometry(0.007, 0.007, head.length(), 3, 1, true);
    sculpt.add(
      between(stem.translate(0, head.length() / 2, 0), new Vector3(), head),
      LEAF_TONES[1],
    );
    heads.push(head);
  }
  const petalsFrom = sculpt.vertices;
  for (const at of heads) {
    const flower = new IcosahedronGeometry(0.056, 0);
    // Normals from the middle make the twenty faces read as one round flower.
    flower.setAttribute('normal', flower.getAttribute('position').clone());
    flower.deleteAttribute('uv');
    sculpt.add(place(flower, { at, scale: [1, 0.85, 1] }), '#ffffff');
  }
  return withAccent(sculpt, (vertex) => (vertex < petalsFrom ? ACCENT.leaf : ACCENT.petal));
}

export function createRockGeometry(): BufferGeometry {
  const geometry = new IcosahedronGeometry(1, 1);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const swell = 0.82 + 0.3 * Math.abs(Math.sin(x * 3.1 + y * 4.7) * Math.cos(z * 3.9 + y));
    position.setXYZ(i, x * swell * 0.42, y * swell * 0.44 + 0.12, z * swell * 0.42);
  }
  geometry.deleteAttribute('uv');
  geometry.computeVertexNormals();
  return withAccent(new Sculpt().add(geometry, '#8D91AB'), () => ACCENT.rock);
}
