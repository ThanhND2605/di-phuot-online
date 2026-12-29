import type { SceneThing, SceneThingKind } from '@phuot/shared';
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { PAINT } from '../look/paint';
import { between, clamp, cylinder, ellipsoid, lathe, mix, place, tube, vec } from '../look/shapes';
import type { Sculpt, Triple } from '../look/shapes';
import { VILLAGE } from '../look/village';
import { CANE_DARK } from '../people/body';
import { shell } from './crowd-people';
import {
  ball,
  BAMBOO,
  bowls,
  box,
  CANE,
  CLAY,
  cloth,
  GOLD,
  GOLD_DARK,
  hearth,
  IRON,
  lantern,
  LEAF,
  post,
  SINK_M,
  SWAY,
} from './roadside-scene-parts';
import type { Builder, Random } from './roadside-scene-parts';

/**
 * Things of the wide scenes. Dozens of them stand together, so each has a few hundred triangles
 * and keeps them for what tells it apart: branches, oranges, patterned cloth, pots.
 */

const PINKS = ['#ff8fb4', '#ff6f9f', '#ffc3d6'];
const BARK = '#6b4a3a';

/** Eight triangles that look round from a few metres: a blossom, a bud, a knob. */
function gem(s: Sculpt, [x, y, z]: Triple, r: number, paint: string, tall = 1): void {
  const corners = [
    [1, 0, 0],
    [0, 0, 1],
    [-1, 0, 0],
    [0, 0, -1],
    [0, tall, 0],
    [0, -tall, 0],
  ];
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute(
      corners.flatMap(([a, b, c]) => [x + a! * r, y + b! * r, z + c! * r]),
      3,
    ),
  );
  geometry.setAttribute('normal', new Float32BufferAttribute(corners.flat(), 3));
  geometry.setIndex(
    [0, 4, 1, 1, 4, 2, 2, 4, 3, 3, 4, 0, 1, 5, 0, 2, 5, 1, 3, 5, 2, 0, 5, 3].map(
      (_, i, all) => all[i - (i % 3) + (2 - (i % 3))]!,
    ),
  );
  s.add(geometry, paint);
}
const fruit = (s: Sculpt, at: Triple, r: number, paint: string): void => {
  s.add(place(ellipsoid(r, r * 0.92, r, 6, 3), { at }), paint);
};
/** A straight stick with three sides. */
const stick = (a: Vector3, b: Vector3, radiusM: number): BufferGeometry =>
  between(
    cylinder(radiusM * 0.7, radiusM, a.distanceTo(b), 3).translate(0, a.distanceTo(b) / 2, 0),
    a,
    b,
  );

const COUNTER_M = 0.94;
const [ROOF_HALF_M, ROOF_FRONT_M, ROOF_BACK_M] = [1.72, -1.42, 1.18];
/** Canvas on four poles over a counter with a skirt; the seller stands behind it. */
function stand(s: Sculpt, paint: string, trim: string): void {
  for (const x of [-1.52, 1.52]) {
    s.add(box(0.075, 2.5 + SINK_M, 0.075, [x, (2.5 - SINK_M) / 2, -1.05]), BAMBOO);
    s.add(box(0.075, 3.05 + SINK_M, 0.075, [x, (3.05 - SINK_M) / 2, 1.05]), BAMBOO);
  }
  s.add(box(2.86, 0.07, 0.86, [0, COUNTER_M - 0.035, -0.42]), '#c08a55');
  s.add(
    box(2.74, COUNTER_M + SINK_M - 0.07, 0.74, [0, (COUNTER_M - SINK_M - 0.07) / 2, -0.42]),
    (_x, y) => (y > 0.3 ? paint : trim),
  );
  const roof = (v: number) => mix(3.12, 2.5, v) + 0.12 * Math.sin(v * Math.PI);
  const stripes = 6;
  for (let i = 0; i < stripes; i++) {
    const x = (u: number) => mix(-ROOF_HALF_M, ROOF_HALF_M, (i + u) / stripes);
    const colour = i % 2 ? trim : paint;
    cloth(
      s,
      1,
      2,
      (u, v) => [x(u), roof(v), mix(ROOF_BACK_M, ROOF_FRONT_M, v)],
      colour,
      () => 0,
    );
    cloth(
      s,
      1,
      1,
      (u, v) => [x(u), roof(1) - v * 0.3, ROOF_FRONT_M],
      colour,
      (_u, v) => v * 0.04,
    );
  }
  for (const side of [-1, 1])
    cloth(
      s,
      2,
      1,
      (u, v) => [side * ROOF_HALF_M, roof(u) - v * 0.32, mix(ROOF_BACK_M, ROOF_FRONT_M, u)],
      side < 0 ? paint : trim,
      (_u, v) => v * 0.035,
    );
}

/** Peach twigs in a pot, the first thing people carry home for the new year. */
function twigs(s: Sculpt, [x, y, z]: Triple, tallM: number, count: number, random: Random): void {
  for (let i = 0; i < count; i++) {
    const turn = (i / count) * Math.PI * 2 + random();
    const tip = vec(
      x + Math.cos(turn) * tallM * 0.38,
      y + tallM * (0.8 + 0.25 * random()),
      z + Math.sin(turn) * tallM * 0.38,
    );
    const root = vec(x, y, z);
    s.add(stick(root, tip, 0.02), BARK);
    for (const share of [1, 0.78, 0.58]) {
      const at = root.clone().lerp(tip, share);
      gem(
        s,
        [at.x + (random() - 0.5) * 0.14, at.y, at.z + (random() - 0.5) * 0.14],
        0.085 + 0.045 * random(),
        PINKS[Math.floor(random() * 3)]!,
        0.8,
      );
    }
  }
}
function vase(s: Sculpt, x: number, y: number, z: number, r: number, paint: string): void {
  s.add(
    shell(
      [
        [y - 0.02, r * 0.75],
        [y + r * 1.1, r],
        [y + r * 1.9, r * 0.72],
      ],
      7,
    ).translate(x, 0, z),
    paint,
  );
}
const peachStall: Builder = (s, { paint = PAINT.red, trim = PAINT.saffron }, random) => {
  stand(s, paint, trim);
  for (const [x, blue] of [
    [-1, '#3f6fb5'],
    [0.05, '#eef3f8'],
    [1.05, '#3f6fb5'],
  ] as const) {
    vase(s, x, COUNTER_M, -0.42, 0.15, blue);
    twigs(s, [x, COUNTER_M + 0.2, -0.42], 1, 6, random);
  }
};

/** Oranges in pyramids, and a kumquat tree in a pot. */
const orangeStall: Builder = (s, { paint = PAINT.red, trim = PAINT.saffron }, random) => {
  stand(s, paint, trim);
  for (const [k, x] of [-0.95, -0.05].entries()) {
    s.add(cylinder(0.4, 0.33, 0.1, 9).translate(x, COUNTER_M + 0.05, -0.42), CANE);
    for (const [layer, count] of [6, 3, 1].entries())
      for (let i = 0; i < count; i++) {
        const turn = (i / count) * Math.PI * 2 + layer * 0.5;
        const out = count > 1 ? 0.29 - layer * 0.13 : 0;
        fruit(
          s,
          [x + Math.cos(turn) * out, COUNTER_M + 0.19 + layer * 0.17, -0.42 + Math.sin(turn) * out],
          0.115,
          k ? (i % 2 ? '#ffb12e' : '#ffa01f') : i % 2 ? '#ff8c1a' : '#ff9d2e',
        );
      }
  }
  vase(s, 0.98, COUNTER_M, -0.42, 0.17, '#b5532f');
  s.add(place(ellipsoid(0.34, 0.42, 0.32, 7, 5), { at: [0.98, COUNTER_M + 0.72, -0.42] }), LEAF);
  for (let i = 0; i < 9; i++) {
    const turn = i * 2.4 + random() * 0.3;
    const y = mix(-0.28, 0.3, (i * 0.37) % 1);
    const r = 0.34 * Math.sqrt(1 - (y / 0.44) ** 2);
    gem(
      s,
      [0.98 + Math.cos(turn) * r, COUNTER_M + 0.72 + y, -0.42 + Math.sin(turn) * r],
      0.06,
      '#ff9a1f',
    );
  }
};

const WEAVES = [
  ['#c9365e', '#ffd257', '#2b2f55', '#4fd0c0'],
  ['#2b2f55', '#ff8fb4', '#ffd257', '#e4452f'],
  ['#1f7f78', '#ffe08a', '#d8447a', '#2b2f55'],
] as const;
/** Bright bands with a zigzag between them, as on every market of the mountains. */
function weave(
  s: Sculpt,
  x: number,
  topM: number,
  z: number,
  widthM: number,
  dropM: number,
  colours: readonly string[],
): void {
  const bands = 6;
  for (let i = 0; i < bands; i++)
    cloth(
      s,
      2,
      1,
      (u, v) => [x + (u - 0.5) * widthM, topM - ((i + v) / bands) * dropM, z],
      colours[i % colours.length]!,
      (_u, v) => ((i + v) / bands) * 0.05,
    );
}
const brocadeStall: Builder = (s, { paint = PAINT.red, trim = PAINT.saffron }) => {
  stand(s, paint, trim);
  for (const [i, x] of [-1.12, 1.12].entries()) weave(s, x, 2.42, -1.12, 0.72, 1.25, WEAVES[i]!);
  weave(s, 0, 2.3, 1, 1.9, 1.15, WEAVES[2]!);
  for (let i = 0; i < 8; i++) {
    const colours = WEAVES[i % 3]!;
    const [column, row] = [i % 4, Math.floor(i / 4)];
    s.add(
      cylinder(0.12, 0.12, 0.66, 7)
        .rotateX(Math.PI / 2)
        .translate(-1.02 + column * 0.4 + row * 0.2, COUNTER_M + 0.12 + row * 0.21, -0.42),
      (_x, _y, z) => (Math.abs(z + 0.42) > 0.3 ? colours[1] : colours[0]),
    );
  }
  for (const [i, y] of [0.05, 0.15, 0.25].entries())
    s.add(box(0.5, 0.1, 0.52, [0.98, COUNTER_M + y, -0.42]), WEAVES[i]![0]);
};

const potStall: Builder = (s, { paint = PAINT.red, trim = PAINT.saffron }, random) => {
  stand(s, paint, trim);
  const glazes = [CLAY, '#7f4a34', '#3f6fb5', '#c9774f', '#5a7f6a', '#e8edf2'];
  const pot = (x: number, y: number, z: number, r: number, paint: string) => {
    s.add(
      shell(
        [
          [y - 0.02, r * 0.6],
          [y + r * 0.8, r],
          [y + r * 1.5, r * 0.62],
          [y + r * 1.75, r * 0.74],
        ],
        8,
      ).translate(x, 0, z),
      paint,
    );
    s.add(cylinder(r * 0.6, r * 0.6, 0.02, 7).translate(x, y + r * 1.62, z), '#4a2a24');
  };
  for (let i = 0; i < 6; i++)
    pot(
      -1.12 + i * 0.45,
      COUNTER_M,
      -0.42 + (i % 2) * 0.12,
      0.15 + 0.06 * random(),
      glazes[i % glazes.length]!,
    );
  // The big jars for maize wine stand on the ground, where everybody walks past.
  for (const [i, x] of [-1.05, -0.35, 0.4, 1.08].entries())
    pot(x, 0, -1.02, 0.2 + (i % 2) * 0.03, glazes[(i + 1) % 4]!);
};

const sweetStall: Builder = (s, { paint = PAINT.red, trim = PAINT.saffron }) => {
  stand(s, paint, trim);
  const sweets = ['#ff7fae', '#ffd257', '#7fbf5f', '#e4452f', '#fff1d0', '#b06fc4'];
  for (const [i, colour] of sweets.entries()) {
    const [x, z] = [-1.08 + (i % 3) * 0.52, i < 3 ? -0.62 : -0.2];
    s.add(
      cylinder(0.22, 0.19, 0.08, 8).translate(x, COUNTER_M + 0.04 + (i < 3 ? 0 : 0.14), z),
      CANE,
    );
    s.add(
      place(ellipsoid(0.19, 0.13, 0.19, 7, 4), {
        at: [x, COUNTER_M + 0.1 + (i < 3 ? 0 : 0.14), z],
      }),
      colour,
    );
  }
  // Red boxes with a golden ribbon: presents for the grandparents.
  for (const [x, y, z] of [
    [0.7, 0.13, -0.5],
    [1.05, 0.13, -0.38],
    [0.86, 0.38, -0.44],
  ] as const) {
    s.add(box(0.3, 0.24, 0.3, [x, COUNTER_M + y, z]), PAINT.red);
    s.add(box(0.31, 0.25, 0.06, [x, COUNTER_M + y, z]), PAINT.saffron);
  }
  for (const x of [-1.2, 0, 1.2]) lantern(s, x, 2.06, -1.24, 0.95);
};

/** Piglets look out of rattan baskets; every child stops here. */
const pigletBaskets: Builder = (s) => {
  for (const [side, coat] of [
    [-1, '#f3a9a4'],
    [1, '#5a4a52'],
  ] as const) {
    const x = side * 0.58;
    s.add(
      shell(
        [
          [-0.06, 0.36],
          [0.12, 0.45],
          [0.34, 0.42],
        ],
        10,
      ).translate(x, 0, 0),
      (_x, y) => (y > 0.3 || y < 0 ? CANE_DARK : CANE),
    );
    s.add(cylinder(0.4, 0.4, 0.02, 9).translate(x, 0.2, 0), '#e3c274');
    for (const [dx, dz, turn] of [
      [-0.12, 0.06, 0.4],
      [0.15, -0.02, -0.5],
    ] as const) {
      const at = (geometry: BufferGeometry) => geometry.rotateY(turn).translate(x + dx, 0, dz);
      s.add(at(ball(0.13, 0.13, 0.2, [0, 0.34, 0.03])), coat);
      s.add(at(ball(0.11, 0.105, 0.11, [0, 0.45, -0.16])), coat);
      s.add(
        at(
          cylinder(0.045, 0.05, 0.05, 6)
            .rotateX(Math.PI / 2)
            .translate(0, 0.43, -0.27),
        ),
        '#ffc6bf',
      );
      for (const ear of [-1, 1])
        s.add(at(box(0.07, 0.07, 0.02, [ear * 0.07, 0.55, -0.14], [0, 0, ear * 0.5])), coat);
    }
  }
};

/** The big pot of porridge in the middle of the square, with its bowls beside it. */
const cauldron: Builder = (s) => {
  hearth(s, 0.55, 0.5);
  s.add(
    lathe(
      [
        [0.42, 0.4],
        [0.6, 0.62],
        [0.92, 0.66],
        [0.98, 0.72],
      ],
      { steps: 1, segments: 13 },
    ),
    IRON,
  );
  s.add(cylinder(0.6, 0.6, 0.02, 12).translate(0, 0.985, 0), '#f6e2b4');
  for (const [x, z, paint] of [
    [0.2, 0.1, '#7fbf5f'],
    [-0.24, -0.12, '#e4573d'],
    [0.05, -0.3, '#7fbf5f'],
  ] as const)
    gem(s, [x, 1, z], 0.07, paint, 0.4);
  s.add(stick(vec(0.12, 0.98, 0.05), vec(0.42, 1.5, 0.2), 0.025), PAINT.wood);
};

const lowTable: Builder = (s) => {
  s.add(cylinder(0.56, 0.54, 0.06, 12).translate(0, 0.45, 0), '#a8703f');
  for (const x of [-0.26, 0.26])
    s.add(box(0.09, 0.45 + SINK_M, 0.5, [x, (0.42 - SINK_M) / 2, 0]), VILLAGE.frame);
  bowls(s, -0.3, 0.48, 0.02, 1);
  bowls(s, 0.3, 0.48, -0.04, 1);
  bowls(s, 0.02, 0.48, 0.26, 2);
  s.add(cylinder(0.12, 0.09, 0.05, 8).translate(0, 0.51, -0.24), '#7fbf5f');
};

/** A real peach tree, taller than the stalls: pink clouds that riders see from the last bend. */
const blossomTree: Builder = (s, _thing, random) => {
  s.add(
    tube([vec(0, -SINK_M, 0), vec(0.1, 0.9, 0.04), vec(-0.04, 1.8, 0)], [0.17, 0.12, 0.09], {
      segments: 6,
      steps: 4,
      capSteps: 1,
    }),
    BARK,
  );
  for (let i = 0; i < 6; i++) {
    const turn = (i / 6) * Math.PI * 2 + random() * 0.6;
    const reach = 0.95 + 0.45 * random();
    const tip = vec(Math.cos(turn) * reach, 2.75 + 0.9 * random(), Math.sin(turn) * reach);
    const fork = vec(0, 1.35 + 0.1 * i, 0);
    s.add(stick(fork, tip, 0.06), BARK);
    for (const [share, size] of [
      [1, 0.5],
      [0.62, 0.4],
    ] as const) {
      const at = fork.clone().lerp(tip, share);
      s.add(
        place(ellipsoid(size, size * 0.72, size, 7, 4), {
          at: [at.x, at.y + 0.1, at.z],
          turn: [0, random() * 3, 0],
        }),
        PINKS[(i + (share < 1 ? 1 : 0)) % 3]!,
      );
    }
    for (let k = 0; k < 3; k++)
      gem(
        s,
        [
          tip.x + (random() - 0.5) * 1.1,
          tip.y + 0.1 + (random() - 0.5) * 0.7,
          tip.z + (random() - 0.5) * 1.1,
        ],
        0.12,
        '#ffd9e5',
        0.8,
      );
  }
  s.add(place(ellipsoid(0.62, 0.46, 0.62, 8, 4), { at: [0, 3.6, 0] }), PINKS[0]!);
};

/** Small step-through bike on its stand, front wheel towards the road. */
const parkedBike: Builder = (s, { paint = PAINT.red }) => {
  const wheel = (z: number) => {
    s.add(
      cylinder(0.27, 0.27, 0.1, 11)
        .rotateZ(Math.PI / 2)
        .translate(0, 0.27, z),
      PAINT.tire,
    );
    s.add(
      cylinder(0.15, 0.15, 0.11, 8)
        .rotateZ(Math.PI / 2)
        .translate(0, 0.27, z),
      PAINT.chrome,
    );
  };
  wheel(-0.62);
  wheel(0.58);
  s.add(place(ellipsoid(0.17, 0.2, 0.46, 8, 5), { at: [0, 0.62, 0.42] }), paint);
  s.add(box(0.2, 0.12, 0.62, [0, 0.42, -0.05]), paint);
  s.add(box(0.34, 0.5, 0.07, [0, 0.62, -0.4], [-0.3, 0, 0]), paint);
  s.add(box(0.25, 0.1, 0.62, [0, 0.83, 0.38]), PAINT.ink);
  s.add(stick(vec(0, 0.27, -0.62), vec(0, 1.02, -0.36), 0.035), PAINT.chrome);
  s.add(box(0.62, 0.05, 0.06, [0, 1.03, -0.36]), PAINT.ink);
  s.add(ball(0.1, 0.1, 0.09, [0, 0.95, -0.44]), PAINT.headlight);
  s.add(stick(vec(0.02, 0.3, 0.2), vec(0.26, -0.05, 0.24), 0.025), PAINT.steel);
};

/** Two poles and a red banner between them: here is the way in. */
const marketGate: Builder = (
  s,
  { paint = PAINT.red, trim = PAINT.saffron, heightM = 4.6 },
  random,
) => {
  const half = 2.55;
  for (const x of [-half, half]) {
    s.add(post(x, 0, heightM, 0.08), BAMBOO);
    twigs(s, [x * 0.97, heightM - 0.75, 0], 0.9, 4, random);
    lantern(s, x * 0.86, heightM - 1.55, 0, 1.3);
  }
  s.add(box(half * 2 + 0.5, 0.09, 0.09, [0, heightM - 0.12, 0]), BAMBOO);
  const sag = (u: number) => 0.16 * Math.sin(u * Math.PI);
  for (const [from, to, colour] of [
    [0, 0.12, trim],
    [0.12, 0.86, paint],
    [0.86, 1, trim],
  ] as const)
    cloth(
      s,
      8,
      1,
      (u, v) => [(u - 0.5) * half * 1.86, heightM - 0.2 - mix(from, to, v) * 0.82 - sag(u), 0],
      colour,
      (_u, v) => mix(from, to, v) * 0.07,
    );
  // Golden coins instead of letters: everybody can read them.
  for (const x of [-1.3, 0, 1.3])
    for (const face of [-1, 1])
      s.add(
        cylinder(0.2, 0.2, 0.02, 10)
          .rotateX(Math.PI / 2)
          .translate(x, heightM - 0.68 - sag(0.5 + x / 4.8), face * 0.07),
        trim,
      );
};

/** A pole and the string of paper flags to the next one. */
const flagLine: Builder = (
  s,
  { paint = PAINT.red, trim = PAINT.saffron, heightM = 5.5, driftRightM, driftOutM },
  _random,
  groundM,
) => {
  s.add(post(0, 0, heightM, 0.05), BAMBOO);
  gem(s, [0, heightM + 0.06, 0], 0.1, PAINT.saffron);
  if (driftRightM === undefined || driftOutM === undefined) return;
  const from = vec(0, heightM - 0.1, 0);
  const to = vec(driftRightM, heightM - 0.1 + groundM(driftRightM, driftOutM), driftOutM);
  const length = from.distanceTo(to);
  const at = (t: number) => {
    const p = from.clone().lerp(to, t);
    p.y -= Math.sin(t * Math.PI) * length * 0.075;
    return p;
  };
  const along = to.clone().sub(from).setY(0).normalize();
  const strands = 6;
  for (let i = 0; i < strands; i++)
    s.add(stick(at(i / strands), at((i + 1) / strands), 0.014), PAINT.cream);
  const colours = [paint, trim, '#fff1d0', '#3e8fd0'];
  const count = Math.round(length / 0.85);
  for (let i = 0; i < count; i++) {
    const p = at((i + 0.5) / count);
    cloth(
      s,
      1,
      1,
      (u, v) => {
        const across = (u - 0.5) * 0.46 * (1 - v);
        return [p.x + along.x * across, p.y - v * 0.55, p.z + along.z * across];
      },
      colours[i % colours.length]!,
      (_u, v) => v * 0.09,
    );
  }
};

/** Rice is beaten out against a tub, onto a wide cloth with the golden heap of the day. */
const threshMat: Builder = (s, _thing, random) => {
  s.add(box(5.1, 0.05, 3.7, [0, 0.04, 0]), '#4f86c6');
  s.add(box(4.8, 0.05, 3.4, [0, 0.05, 0]), '#6fa3d8');
  s.add(place(ellipsoid(1.05, 0.62, 0.8, 11, 6), { at: [1.35, 0.05, 0.75] }), (_x, y) =>
    y > 0.35 ? '#ffd35c' : GOLD,
  );
  s.add(place(ellipsoid(0.7, 0.36, 0.55, 9, 5), { at: [-1.6, 0.05, 1.05] }), GOLD_DARK);
  // The tub widens upwards; a screen behind it keeps the grain from flying off.
  for (const [w, d, x, z, turn] of [
    [1.7, 0.06, 0, -0.95, 0.22],
    [1.7, 0.06, 0, 0.05, -0.22],
  ] as const)
    s.add(box(w, 0.66, d, [x, 0.36, z], [turn, 0, 0]), PAINT.wood);
  for (const side of [-1, 1])
    s.add(box(0.06, 0.66, 0.95, [side * 0.86, 0.36, -0.45], [0, 0, -side * 0.12]), PAINT.wood);
  s.add(box(1.6, 0.04, 0.9, [0, 0.3, -0.45]), GOLD);
  for (const x of [-1.05, 1.05]) s.add(stick(vec(x, 0, 0.32), vec(x, 1.9, 0.42), 0.04), BAMBOO);
  cloth(
    s,
    3,
    2,
    (u, v) => [mix(-1.05, 1.05, u), 1.85 - v * 1.2, 0.42 + 0.12 * Math.sin(u * Math.PI)],
    '#fff1d0',
    (u, v) => 0.05 * v * Math.sin(u * Math.PI),
  );
  for (let i = 0; i < 6; i++) {
    const turn = random() * 6.3;
    s.add(
      place(ellipsoid(0.09, 0.06, 0.5, 5, 3), {
        at: [-2 + i * 0.12 + random() * 0.4, 0.12, -1.3 + random() * 0.8],
        turn: [0, turn, 0],
      }),
      i % 2 ? GOLD : '#d9c069',
    );
  }
};

/** Two wheels, a load of sheaves, and shafts for the buffalo in front. */
const buffaloCart: Builder = (s, _thing, random) => {
  for (const side of [-1, 1]) {
    s.add(
      cylinder(0.5, 0.5, 0.09, 13)
        .rotateZ(Math.PI / 2)
        .translate(side * 0.82, 0.5, 1),
      PAINT.wood,
    );
    s.add(
      cylinder(0.38, 0.38, 0.1, 11)
        .rotateZ(Math.PI / 2)
        .translate(side * 0.82, 0.5, 1),
      '#b98250',
    );
    s.add(stick(vec(side * 0.5, 0.66, 1.75), vec(side * 0.46, 0.86, -1.5), 0.045), PAINT.wood);
    s.add(box(0.06, 0.34, 1.7, [side * 0.66, 0.9, 1]), '#b98250');
  }
  s.add(box(0.98, 0.09, 0.12, [0, 1.36, -1.3]), PAINT.wood);
  s.add(box(1.34, 0.08, 1.75, [0, 0.7, 1]), '#a8703f');
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 4);
    const x = i < 8 ? -0.42 + (i % 4) * 0.28 : 0;
    s.add(
      place(ellipsoid(0.19, 0.19, 0.86, 6, 4), {
        at: [x * (1 - row * 0.2), 0.92 + row * 0.27, 1 + (random() - 0.5) * 0.12],
        turn: [0, (random() - 0.5) * 0.2, 0],
      }),
      i % 2 ? GOLD : '#e2b344',
    );
  }
};

/** A point of the kite: across it and up along it, in metres. */
type Point = (across: number, up: number) => Triple;
type Panel = readonly [
  from: number,
  to: number,
  columns: number,
  top: (u: number) => number,
  bottom: (u: number) => number,
  paint: string,
];
/** Outline of half a kite, from the spine outwards; the other half is its mirror image. */
function wings(s: Sculpt, point: Point, panels: readonly Panel[], kind: number): void {
  for (const side of [-1, 1])
    for (const [from, to, columns, top, bottom, paint] of panels)
      cloth(
        s,
        columns,
        1,
        (u, v) => {
          const across = mix(from, to, u);
          return point(side * across, mix(top(across), bottom(across), v));
        },
        paint,
        () => 1,
        kind,
      );
}
/** A long ribbon behind the kite; the shader sends waves down it. */
function ribbon(
  s: Sculpt,
  point: Point,
  [across, up]: readonly [number, number],
  lengthM: number,
  widthM: number,
  paint: string,
  kind: number,
): void {
  cloth(
    s,
    1,
    9,
    (u, v) => {
      const [x, y, z] = point(across + (u - 0.5) * widthM * (1 - 0.6 * v), up);
      return [x, y - v * lengthM * 0.86, z + v * lengthM * 0.34];
    },
    paint,
    (_u, v) => 1 + v,
    kind,
  );
}
const arc = (a: number, reach: number) => Math.sqrt(Math.max(0, 1 - (a / reach) ** 2));
const KITES: Record<
  NonNullable<SceneThing['shape']>,
  (s: Sculpt, point: Point, paint: string, trim: string, kind: number) => void
> = {
  /** The crescent with bamboo flutes on its back that hums over the villages at dusk. */
  flute(s, point, paint, trim, kind) {
    const outer = (a: number) => 1.5 * arc(a, 3.9) + 0.5 * (a / 3.9) ** 2;
    const inner = (a: number) => -0.75 + 1.25 * (a / 3.9) ** 1.6;
    const seam = (a: number) => mix(outer(a), inner(a), 0.32);
    wings(
      s,
      point,
      [
        [0, 3.9, 6, outer, seam, trim],
        [0, 3.9, 6, seam, inner, paint],
        [0, 1.1, 2, (a) => inner(a), (a) => -2.5 + 0.7 * a, trim],
      ],
      kind,
    );
    const bar = [-1, -0.5, 0, 0.5, 1].map((a) => point(a, 1.75));
    for (const [i, at] of bar.entries())
      s.add(place(ellipsoid(0.13, 0.42, 0.13, 6, 4), { at }), i % 2 ? BAMBOO : PAINT.wood, {
        cloth: { kind, along: Array.from({ length: 64 }, () => 1) },
      });
    for (const a of [-0.7, 0.7]) ribbon(s, point, [a, -2], 8, 0.5, a < 0 ? paint : trim, kind);
  },
  bird(s, point, paint, trim, kind) {
    const front = (a: number) => 0.5 + 0.55 * Math.sin((a / 3.6) * Math.PI) - 0.1 * a;
    const back = (a: number) => -0.75 + 0.16 * a + 0.16 * Math.cos(a * 5);
    const seam = (a: number) => mix(front(a), back(a), 0.55);
    wings(
      s,
      point,
      [
        [0, 3.6, 8, front, seam, paint],
        [0, 3.6, 8, seam, back, trim],
        [0, 0.36, 1, (a) => 1.75 - a * 1.2, () => 0.4, paint],
        [0, 1.15, 2, (a) => -0.7 - a * 1.3, (a) => -2.7 + a * 0.5, '#ffb12e'],
      ],
      kind,
    );
    for (const a of [-0.55, 0.55]) ribbon(s, point, [a, -2.3], 5, 0.34, trim, kind);
  },
  fish(s, point, paint, trim, kind) {
    const side = (y: number) => 1.45 * Math.sin(clamp((2.3 - y) / 4.6) * Math.PI) ** 0.75;
    // Bands across the body are its scales.
    const bands = [2.3, 1.7, 1.1, 0.5, -0.1, -0.7, -1.3, -2.1];
    for (let i = 1; i < bands.length; i++) {
      const [high, low] = [bands[i - 1]!, bands[i]!];
      cloth(
        s,
        2,
        1,
        (u, v) => {
          const y = mix(high, low, v);
          return point((u - 0.5) * 2 * Math.max(0.12, side(y)), y);
        },
        i === 1 ? '#fff1d0' : i % 2 ? trim : paint,
        () => 1,
        kind,
      );
    }
    wings(
      s,
      point,
      [
        [1.1, 2.3, 1, (a) => 0.9 - (a - 1.1) * 0.7, (a) => -0.4 - (a - 1.1) * 0.5, trim],
        [0, 1.5, 2, (a) => -1.95 - a * 0.7, (a) => -2.5 - a * 0.9, paint],
      ],
      kind,
    );
    for (const a of [-1, 1]) ribbon(s, point, [a, -2.9], 6, 0.42, a < 0 ? paint : trim, kind);
  },
};
/** The string starts in the raised hand of a child of the usual size, see KITE_RAD. */
const HAND_M = 1.23;
/** Seen from the road they are sixty metres away and still have to be told apart. */
const KITE_SIZE = 1.3;
const highKite: Builder = (
  s,
  {
    paint = PAINT.red,
    trim = PAINT.saffron,
    heightM = 22,
    driftRightM = 8,
    driftOutM = 8,
    shape = 'bird',
  },
) => {
  const kind = SWAY.kite + Object.keys(KITES).indexOf(shape);
  const start = vec(0, HAND_M, 0);
  const up = vec(driftRightM, heightM, driftOutM);
  const at = (t: number) => {
    const p = start.clone().lerp(up, t);
    // A string sags below the straight line.
    p.y -= Math.sin(t * Math.PI) * heightM * 0.08;
    return p;
  };
  const strands = 12;
  for (let i = 0; i < strands; i++) {
    const [a, b] = [at(i / strands), at((i + 1) / strands)];
    // Thicker higher up, or the last metres would be thinner than a pixel.
    const strand = stick(a, b, 0.012 + 0.018 * (i / strands));
    const position = strand.getAttribute('position');
    const along = Array.from(
      { length: position.count },
      (_, k) => ((i + clamp((position.getY(k) - a.y) / (b.y - a.y))) / strands) ** 1.5,
    );
    s.add(strand, PAINT.cream, { cloth: { kind, along } });
  }
  // Facing whoever holds it, and leaning back on the wind.
  const across = vec(-driftOutM, 0, driftRightM).normalize();
  const back = vec(driftRightM, 0, driftOutM).normalize();
  const tall = back.clone().multiplyScalar(0.42).setY(0.9).normalize();
  KITES[shape](
    s,
    (a, b) =>
      up
        .clone()
        .addScaledVector(across, a * KITE_SIZE)
        .addScaledVector(tall, b * KITE_SIZE)
        .toArray(),
    paint,
    trim,
    kind,
  );
};

export const MARKET_BUILDERS = {
  'peach-stall': peachStall,
  'orange-stall': orangeStall,
  'brocade-stall': brocadeStall,
  'pot-stall': potStall,
  'sweet-stall': sweetStall,
  'piglet-baskets': pigletBaskets,
  cauldron,
  'low-table': lowTable,
  'blossom-tree': blossomTree,
  'parked-bike': parkedBike,
  'market-gate': marketGate,
  'flag-line': flagLine,
  'thresh-mat': threshMat,
  'buffalo-cart': buffaloCart,
  'high-kite': highKite,
} satisfies Partial<Record<SceneThingKind, Builder>>;
