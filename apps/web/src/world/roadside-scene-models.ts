import type { SceneThing, SceneThingKind } from '@phuot/shared';
import { BufferGeometry, Float32BufferAttribute, Matrix4 } from 'three';
import { PAINT } from '../look/paint';
import { seeded } from '../look/seeded';
import {
  cylinder,
  ellipsoid,
  lathe,
  loft,
  mix,
  place,
  ring,
  Sculpt,
  sheet,
  tube,
  vec,
  X_AXIS,
  Z_AXIS,
} from '../look/shapes';
import type { Paint, Triple } from '../look/shapes';
import { VILLAGE } from '../look/village';
import { CANE_DARK } from '../people/body';
import { shell } from './crowd-people';
import { MARKET_BUILDERS } from './roadside-market-models';
import {
  ball,
  BAMBOO,
  blossom,
  bowls,
  box,
  CANE,
  CLAY,
  cloth,
  EMBER,
  flag,
  GOLD,
  GOLD_DARK,
  hearth,
  IRON,
  kettle,
  lantern,
  LEAF,
  post,
  SINK_M,
} from './roadside-scene-parts';
import type { Builder } from './roadside-scene-parts';

/**
 * Things of the roadside scenes, built from the shapes of the village. Origin on the ground,
 * forward (-Z) is the road. Legs reach below the ground, because a verge is rarely level.
 */

function cob(s: Sculpt, at: Triple, turn: Triple, size = 1): void {
  s.add(place(ellipsoid(0.055, 0.16, 0.055, 6, 4), { at, turn, scale: size }), VILLAGE.corn);
}

const brazier: Builder = (s) => {
  // Clay pot on three stones, embers glowing through the grid.
  s.add(
    lathe(
      [
        [-0.05, 0.2],
        [0.1, 0.27],
        [0.36, 0.31],
        [0.44, 0.33],
      ],
      { steps: 1, segments: 11 },
    ),
    (_x, y) => (y > 0.4 ? '#c9774f' : CLAY),
  );
  s.add(cylinder(0.28, 0.28, 0.03, 11).translate(0, 0.44, 0), EMBER, { glow: 1.6 });
  for (const x of [-0.16, 0, 0.16]) s.add(box(0.025, 0.02, 0.62, [x, 0.5, 0]), IRON);
  for (const [i, x] of [-0.19, -0.03, 0.14].entries())
    cob(s, [x, 0.55, (i % 2) * 0.05], [Math.PI / 2, 0, 0.25 - i * 0.2], 1.15);
  s.add(ball(0.09, 0.06, 0.09, [0.42, 0.05, 0.08]), VILLAGE.stoneDark);
  s.add(ball(0.09, 0.06, 0.08, [-0.4, 0.05, -0.1]), VILLAGE.stone);
};

const cornBaskets: Builder = (s, _thing, random) => {
  for (const side of [-1, 1]) {
    const x = side * 0.74;
    s.add(
      shell(
        [
          [-0.04, 0.02],
          [-0.03, 0.26],
          [0.2, 0.35],
          [0.36, 0.38],
        ],
        11,
      ).translate(x, 0, 0),
      (_x, y) => (y > 0.3 ? CANE_DARK : CANE),
    );
    s.add(ball(0.35, 0.1, 0.35, [x, 0.33, 0]), LEAF);
    for (let i = 0; i < 7; i++) {
      const turn = i * 2.4;
      const out = i === 0 ? 0 : 0.2;
      cob(
        s,
        [x + Math.cos(turn) * out, 0.47 + 0.03 * random(), Math.sin(turn) * out],
        [Math.sin(turn) * 0.7, 0, -Math.cos(turn) * 0.7],
        1.2,
      );
    }
    for (const [dx, dz] of [
      [0.33, 0],
      [-0.16, 0.29],
      [-0.16, -0.29],
    ] as const)
      s.add(
        tube([vec(x + dx, 0.34, dz), vec(x, 1.05, 0)], 0.012, {
          segments: 4,
          steps: 2,
          capSteps: 1,
        }),
        CANE_DARK,
      );
  }
  // The shoulder pole rests on its slings, ready for the way home.
  s.add(
    tube([vec(-1.12, 1.03, 0), vec(0, 1.13, 0), vec(1.12, 1.03, 0)], 0.035, {
      segments: 6,
      steps: 6,
      flatten: 0.7,
    }),
    BAMBOO,
  );
};

const parasol: Builder = (s, { paint = PAINT.red, trim = PAINT.saffron }) => {
  const [top, edge, radius, ribs] = [3.15, 2.45, 1.62, 10];
  s.add(post(0, 0, top + 0.12, 0.04), PAINT.cream);
  s.add(cylinder(0.24, 0.3, 0.16, 10).translate(0, 0.04, 0), VILLAGE.stoneDark);
  for (let i = 0; i < ribs; i++) {
    const angle = (u: number) => ((i + u) / ribs) * Math.PI * 2;
    const at = (u: number, v: number): Triple => {
      const r = radius * Math.min(1, v * 1.25);
      // The rim hangs between the ribs.
      const drop = v > 0.8 ? edge - 0.22 : mix(top, edge, (v * 1.25) ** 1.5);
      return [Math.cos(angle(u)) * r, drop, Math.sin(angle(u)) * r];
    };
    cloth(s, 1, 5, at, i % 2 ? trim : paint, (_u, v) => (v > 0.9 ? 0.03 : 0));
  }
  s.add(ball(0.07, 0.09, 0.07, [0, top + 0.16, 0]), trim);
};

const stool: Builder = (s, { paint = PAINT.red }) => {
  s.add(
    shell(
      [
        [-0.05, 0.21],
        [0.24, 0.16],
        [0.28, 0.2],
        [0.31, 0.2],
        [0.32, 0.01],
      ],
      9,
    ),
    paint,
  );
};

/** Low table, a pot of tea and more cups than people: there is room for a guest. */
const teaTable: Builder = (s) => {
  const topM = 0.46;
  s.add(cylinder(0.54, 0.52, 0.06, 14).translate(0, topM - 0.03, 0), '#a8703f');
  s.add(cylinder(0.44, 0.44, 0.012, 12).translate(0, topM + 0.004, 0), '#c48a52');
  for (const x of [-0.3, 0.3])
    for (const z of [-0.26, 0.26])
      s.add(box(0.07, topM + SINK_M, 0.07, [x, (topM - SINK_M) / 2, z]), VILLAGE.frame);
  const jade = '#5fa892';
  s.add(ball(0.17, 0.14, 0.17, [0, topM + 0.14, 0.05]), jade);
  s.add(ball(0.08, 0.05, 0.08, [0, topM + 0.28, 0.05]), '#7cc0a9');
  s.add(
    tube(
      [vec(0.13, topM + 0.12, 0.05), vec(0.22, topM + 0.16, 0.05), vec(0.27, topM + 0.27, 0.05)],
      0.028,
      {
        segments: 5,
        steps: 3,
        capSteps: 1,
      },
    ),
    jade,
  );
  s.add(
    tube(
      [vec(-0.14, topM + 0.2, 0.05), vec(-0.27, topM + 0.18, 0.05), vec(-0.15, topM + 0.07, 0.05)],
      0.02,
      { segments: 5, steps: 4, capSteps: 1 },
    ),
    jade,
  );
  for (const [x, z] of [
    [-0.27, -0.22],
    [-0.02, -0.33],
    [0.25, -0.24],
    [-0.3, 0.2],
  ] as const) {
    s.add(
      shell(
        [
          [topM, 0.045],
          [topM + 0.09, 0.065],
        ],
        7,
      ).translate(x, 0, z),
      PAINT.cream,
    );
    s.add(cylinder(0.055, 0.055, 0.01, 7).translate(x, topM + 0.07, z), '#9d6436');
  }
};

const kettleStove: Builder = (s) => {
  hearth(s, 0.3, 0.48);
  kettle(s, 0.48, IRON, 1.05);
};

const thatchRoof: Builder = (s, _thing, random) => {
  for (const x of [-1.5, 1.5])
    for (const z of [-0.95, 0.95]) s.add(post(x, z, 2.42, 0.055), BAMBOO);
  for (const z of [-0.95, 0.95])
    s.add(
      tube([vec(-1.65, 2.36, z), vec(1.65, 2.36, z)], 0.045, {
        segments: 5,
        steps: 2,
        capSteps: 1,
      }),
      CANE_DARK,
    );
  const layer = (y: number, a: number, c: number) =>
    ring(vec(0, y, 0), X_AXIS, Z_AXIS, a, c, { power: 3.4, segments: 18 });
  // Two layers of straw; the lower one shows its darker cut ends.
  const straw: Paint = (x, y, z) =>
    (Math.round((x + z) * 7) + Math.round(y * 5)) % 3 ? '#d9b566' : '#c79f50';
  s.add(loft([layer(2.2, 1.88, 1.28), layer(2.36, 1.86, 1.26), layer(2.86, 1.25, 0.66)]), straw);
  s.add(loft([layer(2.74, 1.42, 0.84), layer(2.86, 1.4, 0.82), layer(3.3, 0.86, 0.1)]), '#e3c274');
  s.add(
    tube([vec(-0.98, 3.3, 0), vec(0.98, 3.3, 0)], 0.09, { segments: 6, steps: 2, capSteps: 1 }),
    CANE_DARK,
  );
  for (const side of [-1, 1]) {
    s.add(ball(0.13, 0.17, 0.13, [side * 1.15, 1.98 - 0.05 * random(), -0.95]), VILLAGE.lantern, {
      glow: 0.9,
    });
    s.add(cylinder(0.06, 0.06, 0.05, 7).translate(side * 1.15, 2.17, -0.95), PAINT.saffron);
  }
};

/** Counter under a striped awning; the seller stands behind it. */
function stall(s: Sculpt, paint: string, trim: string): number {
  const counterM = 0.98;
  for (const x of [-1.5, 1.5]) {
    s.add(post(x, -0.98, 2.44, 0.05), BAMBOO);
    s.add(post(x, 1.02, 2.98, 0.05), BAMBOO);
  }
  s.add(box(2.75, 0.07, 0.78, [0, counterM - 0.035, -0.32]), '#b98250');
  for (const x of [-1.25, 1.25])
    s.add(
      box(0.09, counterM + SINK_M, 0.6, [x, (counterM - SINK_M) / 2 - 0.05, -0.3]),
      VILLAGE.frame,
    );
  const stripes = 8;
  const [halfM, frontM, backM] = [1.58, -1.12, 1.1];
  for (let i = 0; i < stripes; i++) {
    const colour = i % 2 ? trim : paint;
    const x = (u: number) => mix(-halfM, halfM, (i + u) / stripes);
    cloth(
      s,
      1,
      3,
      (u, v) => [x(u), mix(3.05, 2.52, v) + 0.1 * Math.sin(v * Math.PI), mix(backM, frontM, v)],
      colour,
      () => 0,
    );
    // The front hem hangs free.
    cloth(
      s,
      1,
      1,
      (u, v) => [x(u), 2.52 - v * 0.3, frontM],
      colour,
      (_u, v) => v * 0.04,
    );
    // The table cloth repeats the stripes where riders look.
    if (i > 0 && i < stripes - 1)
      s.add(
        sheet(
          [0, 1].map((v) => [0, 1].map((u) => vec(x(u) * 0.99, counterM - v * 0.62, -0.72))),
          vec(0, 0.5, 0.4),
        ),
        colour,
      );
  }
  // Both sides are what somebody on the road sees first.
  for (const side of [-1, 1])
    cloth(
      s,
      4,
      1,
      (u, v) => {
        const z = mix(backM, frontM, u);
        const roof = mix(3.05, 2.52, u) + 0.1 * Math.sin(u * Math.PI);
        return [side * halfM, roof - v * 0.34, z];
      },
      side < 0 ? paint : trim,
      (_u, v) => v * 0.035,
    );
  return counterM;
}
const goodsStall: Builder = (s, { paint = '#2f9c8a', trim = PAINT.cream }) => {
  const y = stall(s, paint, trim);
  // Rice cakes in green leaves, tied crosswise with red string.
  for (const [i, [x, dy, z]] of (
    [
      [-1, 0, -0.42],
      [-0.7, 0, -0.42],
      [-0.85, 0.17, -0.4],
      [-0.86, 0, -0.12],
    ] as const
  ).entries()) {
    const turn: Triple = [0, 0.1 * (i - 1.5), 0];
    s.add(box(0.27, 0.16, 0.27, [x, y + 0.08 + dy, z], turn), i % 2 ? '#5d9150' : '#4f8246');
    s.add(box(0.28, 0.165, 0.03, [x, y + 0.08 + dy, z], turn), PAINT.red);
    s.add(box(0.03, 0.165, 0.28, [x, y + 0.08 + dy, z], turn), PAINT.red);
  }
  s.add(cylinder(0.3, 0.24, 0.09, 11).translate(-0.05, y + 0.045, -0.36), CANE);
  for (let i = 0; i < 7; i++) {
    const turn = i * 1.05;
    const out = i < 6 ? 0.16 : 0;
    s.add(
      ball(0.1, 0.095, 0.1, [
        -0.05 + Math.cos(turn) * out,
        y + (i < 6 ? 0.16 : 0.29),
        -0.36 + Math.sin(turn) * out,
      ]),
      '#ff9a3d',
    );
  }
  for (const [i, colour] of ['#e4573d', '#f6c343', '#d8447a'].entries())
    s.add(
      box(0.2, 0.05, 0.3, [0.55 + i * 0.26, y + 0.03 + i * 0.012, -0.36], [0, 0.1 * i, 0]),
      colour,
    );
  lantern(s, -1.2, 2.1, -1.02);
  lantern(s, 1.2, 2.1, -1.02);
};

const cakeStall: Builder = (s, { paint = '#b355b8', trim = '#ffc2dd' }) => {
  const y = stall(s, paint, trim);
  // Buckwheat cakes: round, flat and the colour of plums.
  for (const [x, count] of [
    [-0.95, 4],
    [-0.5, 6],
    [-0.05, 3],
  ] as const) {
    s.add(cylinder(0.21, 0.17, 0.04, 10).translate(x, y + 0.02, -0.36), CANE);
    for (let i = 0; i < count; i++)
      s.add(
        cylinder(0.16, 0.165, 0.05, 10).translate(x + (i % 2) * 0.015, y + 0.07 + i * 0.058, -0.36),
        i % 2 ? '#7d4f78' : '#976592',
      );
  }
  s.add(cylinder(0.13, 0.1, 0.24, 9).translate(0.55, y + 0.12, -0.34), '#e8edf2');
  for (let i = 0; i < 6; i++) {
    const turn = i * 1.05;
    blossom(
      s,
      [0.55 + Math.cos(turn) * 0.12, y + 0.4 + (i % 2) * 0.09, -0.34 + Math.sin(turn) * 0.12],
      0.085,
      i % 2 ? '#fbe6ec' : '#e27fa9',
    );
  }
  bowls(s, 1, y, -0.36, 3);
};

const cakeGriddle: Builder = (s) => {
  hearth(s, 0.4, 0.6);
  s.add(cylinder(0.44, 0.36, 0.09, 13).translate(0, 0.64, 0), IRON);
  for (const [i, turn] of [0.4, 1.97, 3.54, 5.11].entries())
    s.add(
      cylinder(0.14, 0.145, 0.05, 9).translate(Math.cos(turn) * 0.2, 0.7, Math.sin(turn) * 0.2),
      i % 2 ? '#8d5a86' : '#a5719f',
    );
};

/** Bamboo with its leafy tip, a red banner and lanterns, put up for the New Year. */
const newYearPole: Builder = (s, { paint = PAINT.red, heightM = 9 }) => {
  s.add(cylinder(0.4, 0.42, 0.3 + SINK_M, 9).translate(0, (0.3 - SINK_M) / 2, 0), VILLAGE.stone);
  const tip = vec(0.5, heightM - 0.35, 0.35);
  s.add(
    tube(
      [vec(0, 0, 0), vec(0, heightM * 0.7, 0), vec(0.12, heightM * 0.93, 0.08), tip],
      [0.075, 0.06, 0.04, 0.02],
      {
        segments: 6,
        steps: 9,
      },
    ),
    BAMBOO,
  );
  for (let i = 0; i < 5; i++)
    s.add(
      ball(
        0.42,
        0.07,
        0.13,
        [0.12 + i * 0.1, heightM * 0.93 - i * 0.05, 0.1],
        [0.3 * (i - 2), i * 1.25, -0.35],
      ),
      i % 2 ? '#7fae5c' : LEAF,
    );
  flag(s, { x: 0.06, topM: heightM * 0.88, widthM: 1, lengthM: 4.2, paint, trim: PAINT.saffron });
  for (const [i, y] of [heightM * 0.5, heightM * 0.42].entries())
    lantern(s, i ? 0.22 : -0.22, y - 0.35, 0, 1.25);
};
const STRAW_LAYERS: readonly (readonly [fromM: number, lowM: number, highM: number])[] = [
  [-SINK_M, 1.02, 1.06],
  [0.45, 1.24, 1.14],
  [1.05, 1.28, 1.08],
  [1.65, 1.2, 0.92],
  [2.2, 1.04, 0.7],
  [2.7, 0.82, 0.42],
  [3.15, 0.54, 0.1],
];
/** Trodden layer upon layer around a pole, each hanging over the one below. */
const strawStack: Builder = (s) => {
  for (const [i, [fromM, lowM, highM]] of STRAW_LAYERS.entries()) {
    const toM = STRAW_LAYERS[i + 1]?.[0] ?? 3.6;
    s.add(
      shell(
        [
          [fromM - (i ? 0.1 : 0), lowM],
          [toM, highM],
        ],
        11,
      ).rotateY(i * 0.7),
      (_x, y) => (y < fromM ? '#b98f45' : i ? (i % 2 ? '#e2c272' : '#d6b25f') : '#a88445'),
    );
  }
  s.add(post(0, 0, 4.3, 0.05), BAMBOO);
  s.add(ball(0.16, 0.12, 0.16, [0, 3.62, 0]), CANE_DARK);
};

/** Straw that smoulders after the harvest, whose smoke hangs over the valleys in these weeks. */
const strawFire: Builder = (s, _thing, random) => {
  s.add(ball(0.68, 0.06, 0.6, [0, 0, 0]), '#5a4d49');
  s.add(ball(0.46, 0.3, 0.42, [0, 0.02, 0]), (_x, y) => (y > 0.2 ? '#8b6a3a' : '#4c4140'));
  for (let i = 0; i < 5; i++) {
    const turn = i * 1.25 + random() * 0.6;
    const [x, z] = [Math.cos(turn), Math.sin(turn)];
    s.add(ball(0.1, 0.06, 0.09, [x * 0.38, 0.12, z * 0.34]), EMBER, { glow: 1.6 });
    s.add(
      cylinder(0.03, 0.05, 0.5, 5)
        .rotateZ(1.05)
        .rotateY(-turn)
        .translate(x * 0.36, 0.22, z * 0.32),
      i % 2 ? GOLD : GOLD_DARK,
    );
  }
};

/** Bright cloth on a bamboo pole keeps sparrows off the grain, and shows riders where it is cut. */
const birdBanner: Builder = (s, { paint = PAINT.red, heightM = 7.5 }) => {
  s.add(
    tube(
      [vec(0, -SINK_M, 0), vec(0, heightM * 0.6, 0), vec(0.05, heightM, 0.1)],
      [0.06, 0.05, 0.025],
      {
        segments: 5,
        steps: 6,
      },
    ),
    BAMBOO,
  );
  flag(s, { x: 0, topM: heightM - 0.1, widthM: 1.05, lengthM: 3.6, paint, trim: PAINT.cream });
};

const waterMat: Builder = (s) => {
  s.add(box(1.4, 0.04, 0.9, [0, 0.03, 0]), '#d8b46b');
  for (const z of [-0.36, 0.36]) s.add(box(1.4, 0.045, 0.07, [0, 0.032, z]), PAINT.red);
  s.add(cylinder(0.3, 0.26, 0.06, 10).translate(0.3, 0.08, 0.02), CANE);
  kettle(s, 0.06, '#d9dee8', 1.1);
  bowls(s, 0.42, 0.11, -0.05, 2);
  bowls(s, 0.2, 0.11, 0.1, 1);
  bowls(s, -0.45, 0.06, -0.2, 1);
};

const buckwheat: Builder = (s, _thing, random) => {
  const colours = ['#f2a9c6', '#fbe6ec', '#e27fa9', '#f7cfdd'];
  for (const x of [-0.62, 0.02, 0.64])
    s.add(ball(0.5, 0.36, 0.46, [x, 0.1, (random() - 0.5) * 0.2]), LEAF);
  for (let i = 0; i < 27; i++) {
    const x = -1.05 + (i % 9) * 0.262 + (random() - 0.5) * 0.12;
    const z = (Math.floor(i / 9) - 1) * 0.32 + (random() - 0.5) * 0.14;
    s.add(
      place(ellipsoid(0.115, 0.09, 0.115, 6, 3), {
        at: [x, 0.5 - Math.abs(z) * 0.35 + random() * 0.16, z],
        scale: 0.85 + random() * 0.4,
      }),
      colours[i % 4]!,
    );
  }
};

const BUILDERS: Record<SceneThingKind, Builder> = {
  ...MARKET_BUILDERS,
  brazier,
  'corn-baskets': cornBaskets,
  parasol,
  stool,
  'tea-table': teaTable,
  'kettle-stove': kettleStove,
  'thatch-roof': thatchRoof,
  'cake-stall': cakeStall,
  'goods-stall': goodsStall,
  'new-year-pole': newYearPole,
  'straw-stack': strawStack,
  'straw-fire': strawFire,
  'bird-banner': birdBanner,
  'water-mat': waterMat,
  'cake-griddle': cakeGriddle,
  buckwheat,
};

/** One thing on the ground at the origin; seed varies what grows or was put down by hand. */
export function sceneThingGeometry(
  thing: SceneThing,
  seed: number,
  where = new Matrix4(),
  /** Height of the ground so far to the right and behind, for what stands on two feet far apart. */
  groundM: (x: number, z: number) => number = () => 0,
): BufferGeometry {
  const s = new Sculpt();
  BUILDERS[thing.kind](s, thing, seeded(seed), groundM);
  const geometry = s.build().applyMatrix4(where);
  // Merging needs the same attributes everywhere, also on what no wind can move.
  if (!geometry.hasAttribute('cloth'))
    geometry.setAttribute(
      'cloth',
      new Float32BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 2), 2),
    );
  return geometry;
}
