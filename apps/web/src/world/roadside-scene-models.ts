import type { SceneThing, SceneThingKind } from '@phuot/shared';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Matrix4 } from 'three';
import { PAINT } from '../look/paint';
import { seeded } from '../look/seeded';
import {
  clamp,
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

/**
 * Things of the roadside scenes, built from the shapes of the village. Origin on the ground,
 * forward (-Z) is the road. Legs reach below the ground, because a verge is rarely level.
 */

/** What the wind does to a vertex, see SWAY in roadside-scene-material.ts. */
export const SWAY = { flutter: 1, kite: 2, kiteBack: 3 } as const;

const SINK_M = 0.35;
const CANE = '#d9a35c';
const BAMBOO = '#c9b56a';
const EMBER = '#ff7a2e';
const CLAY = '#b0603f';
const LEAF = '#6fa35a';
const GOLD = '#f0c04a';
const GOLD_DARK = '#d79a34';
const IRON = '#3a3f56';

type Random = () => number;
type Builder = (s: Sculpt, thing: SceneThing, random: Random) => void;

const box = (w: number, h: number, d: number, at: Triple, turn?: Triple): BufferGeometry =>
  place(new BoxGeometry(w, h, d), turn ? { at, turn } : { at });
const ball = (a: number, b: number, c: number, at: Triple, turn?: Triple): BufferGeometry =>
  place(ellipsoid(a, b, c, 7, 4), turn ? { at, turn } : { at });
/** Upright stick from below the ground. */
const post = (x: number, z: number, topM: number, radiusM = 0.05, lean = 0): BufferGeometry =>
  tube([vec(x, -SINK_M, z), vec(x + lean, topM, z)], radiusM, {
    segments: 5,
    steps: 2,
    capSteps: 1,
  });

/** Cloth hanging in the wind, both faces; the first column or row is held fast. */
function cloth(
  s: Sculpt,
  columns: number,
  rows: number,
  at: (u: number, v: number) => Triple,
  paint: Paint,
  loose: (u: number, v: number) => number,
  kind: number = SWAY.flutter,
): void {
  const position: number[] = [];
  const along: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= columns; i++) {
      position.push(...at(i / columns, j / rows));
      along.push(loose(i / columns, j / rows));
    }
  const width = columns + 1;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const a = j * width + i;
      index.push(a, a + width, a + 1, a + 1, a + width, a + width + 1);
    }
  for (const back of [false, true]) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
    geometry.setIndex(back ? index.map((_, i) => index[i - (i % 3) + (2 - (i % 3))]!) : index);
    geometry.computeVertexNormals();
    s.add(geometry, paint, { cloth: { kind, along } });
  }
}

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

function kettle(s: Sculpt, y: number, paint: string, size = 1): void {
  const put = (geometry: BufferGeometry) => geometry.scale(size, size, size).translate(0, y, 0);
  s.add(
    put(
      lathe(
        [
          [0, 0.2],
          [0.1, 0.24],
          [0.22, 0.19],
          [0.29, 0.08],
        ],
        { steps: 1, segments: 10 },
      ),
    ),
    paint,
  );
  s.add(put(ball(0.035, 0.035, 0.035, [0, 0.31, 0])), PAINT.cream);
  s.add(
    put(
      tube([vec(0.2, 0.1, 0), vec(0.32, 0.18, 0), vec(0.37, 0.28, 0)], 0.03, {
        segments: 5,
        steps: 3,
        capSteps: 1,
      }),
    ),
    paint,
  );
  s.add(
    put(
      tube([vec(-0.17, 0.2, 0), vec(-0.1, 0.44, 0), vec(0.1, 0.44, 0), vec(0.17, 0.2, 0)], 0.018, {
        segments: 4,
        steps: 6,
        capSteps: 1,
      }),
    ),
    CANE_DARK,
  );
}
/** Clay hearth with a fire inside; the mouth looks at the road. */
function hearth(s: Sculpt, radiusM: number, topM: number): void {
  s.add(
    lathe(
      [
        [-SINK_M, radiusM],
        [0, radiusM * 1.05],
        [topM * 0.7, radiusM],
        [topM, radiusM * 0.86],
      ],
      { steps: 1, segments: 11 },
    ),
    (_x, y) => (y > topM * 0.9 ? '#c9774f' : CLAY),
  );
  s.add(ball(radiusM * 0.45, topM * 0.3, 0.06, [0, topM * 0.36, -radiusM]), '#4a2a24');
  s.add(ball(radiusM * 0.33, topM * 0.18, 0.06, [0, topM * 0.28, -radiusM - 0.02]), EMBER, {
    glow: 1.6,
  });
}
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

/** Flies high above the fields, away from the road; the string starts at the given height. */
function flyKite(
  s: Sculpt,
  { paint = PAINT.red, trim = PAINT.saffron, heightM = 18 }: SceneThing,
  fromM: number,
  kind: number,
): void {
  const start = vec(0, fromM, 0);
  const up = vec(heightM * 0.12, heightM, heightM * 0.3);
  const at = (t: number) => {
    const p = start.clone().lerp(up, t);
    // A string sags below the straight line.
    p.y -= Math.sin(t * Math.PI) * heightM * 0.07;
    return p;
  };
  const loose = (t: number) => t ** 1.5;
  const strands = 14;
  for (let i = 0; i < strands; i++) {
    const [t0, t1] = [i / strands, (i + 1) / strands];
    const [a, b] = [at(t0), at(t1)];
    const strand = tube([a, b], 0.016, { segments: 3, steps: 2, cap: 0.001, capSteps: 1 });
    const position = strand.getAttribute('position');
    const along = Array.from({ length: position.count }, (_, k) =>
      loose(mix(t0, t1, clamp((position.getY(k) - a.y) / (b.y - a.y)))),
    );
    s.add(strand, PAINT.cream, { cloth: { kind, along } });
    if (i < 3) continue;
    // Paper flags lead the eye from the kite down to the children.
    cloth(
      s,
      1,
      1,
      (u, v) => [b.x + (u - 0.5) * 0.7 * (1 - v), b.y - v * 0.7, b.z + (u - 0.5) * 0.5 * (1 - v)],
      i % 2 ? paint : trim,
      () => loose(t1),
      kind,
    );
  }
  // Turned half towards riders of both directions, who see a flat kite edge-on otherwise.
  const across = vec(0.72, 0, 0.7).normalize();
  const tall = vec(-0.2, 0.96, 0.18).normalize();
  const point = (a: number, b: number): Triple => [
    up.x + across.x * a + tall.x * b,
    up.y + across.y * a + tall.y * b,
    up.z + across.z * a + tall.z * b,
  ];
  // As wide as the big flute kites of the villages, or it is lost against the hills.
  const [wing, nose, foot] = [3, 2.5, 4.2];
  for (const side of [-1, 1])
    for (const [end, colour] of [
      [nose, side < 0 ? paint : trim],
      [-foot, side < 0 ? trim : paint],
    ] as const)
      cloth(
        s,
        1,
        1,
        (u, v) => point(side * u * wing * (1 - v), v * end),
        colour,
        () => 1,
        kind,
      );
  for (const [i, x] of [-0.85, 0, 0.85].entries())
    cloth(
      s,
      1,
      6,
      (u, v) => {
        const [px, py, pz] = point(x + (u - 0.5) * 0.6, -foot * 0.86 - v * 7 + Math.abs(x) * 1.6);
        return [px + v * 1.4, py, pz + v * 0.8 + Math.sin(v * 7 + i) * 0.25];
      },
      i === 1 ? paint : trim,
      (_u, v) => 1 + v * 0.7,
      kind,
    );
}
/** The string ends in the raised hand of the child who stands here. */
const kite: Builder = (s, thing) => flyKite(s, thing, 1.17, SWAY.kite);
const tiedKite: Builder = (s, thing) => {
  s.add(post(0, 0, 0.45, 0.035, 0.08), PAINT.wood);
  flyKite(s, thing, 0.4, SWAY.kiteBack);
};

function blossom(s: Sculpt, at: Triple, size: number, paint: string): void {
  s.add(place(ellipsoid(1, 0.82, 1, 6, 4), { at, scale: size }), paint);
}
const flowerTubs: Builder = (s, _thing, random) => {
  for (const [x, paint] of [
    [-0.4, '#ff7fae'],
    [0.36, '#ffc53d'],
  ] as const) {
    s.add(
      shell(
        [
          [-0.05, 0.2],
          [0.24, 0.27],
          [0.27, 0.27],
        ],
        9,
      ).translate(x, 0, 0),
      CANE,
    );
    s.add(ball(0.27, 0.17, 0.26, [x, 0.33, 0]), LEAF);
    for (let i = 0; i < 6; i++) {
      const turn = i * 1.05 + random() * 0.4;
      const out = i === 0 ? 0 : 0.19;
      blossom(
        s,
        [x + Math.cos(turn) * out, 0.52 + 0.1 * random() - out * 0.3, Math.sin(turn) * out],
        0.095,
        i % 3 === 1 ? '#fff1f5' : paint,
      );
    }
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
function bowls(s: Sculpt, x: number, y: number, z: number, count: number): void {
  for (let i = 0; i < count; i++)
    s.add(
      shell(
        [
          [0, 0.06],
          [0.09, 0.14],
        ],
        8,
      ).translate(x, y + i * 0.05, z),
      i % 2 ? '#cfe3ee' : PAINT.cream,
    );
}

const porridgeStall: Builder = (s, { paint = PAINT.red, trim = PAINT.saffron }) => {
  const y = stall(s, paint, trim);
  const x = 0.62;
  s.add(
    lathe(
      [
        [y, 0.27],
        [y + 0.08, 0.33],
        [y + 0.36, 0.34],
        [y + 0.4, 0.36],
      ],
      { steps: 1, segments: 12 },
    ).translate(x, 0, -0.28),
    PAINT.steel,
  );
  s.add(cylinder(0.31, 0.31, 0.02, 12).translate(x, y + 0.4, -0.28), '#f3e3c0');
  s.add(
    tube([vec(x + 0.1, y + 0.4, -0.25), vec(x + 0.32, y + 0.78, -0.12)], 0.018, {
      segments: 4,
      steps: 2,
      capSteps: 1,
    }),
    PAINT.wood,
  );
  bowls(s, 0.05, y, -0.42, 4);
  bowls(s, -0.3, y, -0.3, 3);
  for (const [i, dx] of [-0.75, -1.05].entries()) {
    s.add(cylinder(0.15, 0.12, 0.05, 9).translate(dx, y + 0.03, -0.4), CANE);
    s.add(ball(0.12, 0.07, 0.12, [dx, y + 0.08, -0.4]), i ? '#7fbf5f' : '#e4573d');
  }
  for (const side of [-1, 1]) lantern(s, side * 1.2, 2.1, -1.02);
};
function lantern(s: Sculpt, x: number, y: number, z: number, size = 1): void {
  s.add(
    lathe(
      [
        [-0.2, 0.07],
        [-0.12, 0.17],
        [0.08, 0.18],
        [0.18, 0.07],
      ],
      { steps: 1, segments: 9 },
    )
      .scale(size, size, size)
      .translate(x, y, z),
    VILLAGE.lantern,
    { glow: 1 },
  );
  s.add(
    cylinder(0.075 * size, 0.075 * size, 0.05 * size, 7).translate(x, y + 0.2 * size, z),
    PAINT.saffron,
  );
  s.add(box(0.05 * size, 0.2 * size, 0.05 * size, [x, y - 0.3 * size, z]), PAINT.saffron);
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

const peachTree: Builder = (s, _thing, random) => {
  s.add(
    lathe(
      [
        [-0.1, 0.24],
        [0.18, 0.36],
        [0.42, 0.33],
        [0.5, 0.38],
      ],
      { steps: 1, segments: 11 },
    ),
    (_x, y) => (y > 0.1 && y < 0.3 ? '#3f6fb5' : '#eef3f8'),
  );
  s.add(
    tube([vec(0, 0.4, 0), vec(0.06, 0.9, 0.02), vec(-0.03, 1.35, 0)], [0.085, 0.065, 0.05], {
      segments: 6,
      steps: 4,
    }),
    '#6b4a3a',
  );
  const pinks = ['#ff8fb4', '#ff6f9f', '#ffc3d6'];
  for (let i = 0; i < 6; i++) {
    const turn = (i / 6) * Math.PI * 2 + random() * 0.5;
    const reach = 0.42 + 0.16 * random();
    const topM = 1.7 + 0.75 * random();
    const tip = vec(Math.cos(turn) * reach, topM, Math.sin(turn) * reach);
    s.add(
      tube(
        [vec(0, 1.1 + 0.05 * i, 0), vec(tip.x * 0.55, mix(1.25, topM, 0.5), tip.z * 0.55), tip],
        0.026,
        {
          segments: 4,
          steps: 3,
          capSteps: 1,
        },
      ),
      '#6b4a3a',
    );
    // Blossom sits all along the twigs, thickest at their ends.
    for (const [share, size] of [
      [1, 0.2],
      [0.78, 0.16],
      [0.55, 0.18],
    ] as const)
      blossom(
        s,
        [
          tip.x * share + (random() - 0.5) * 0.16,
          mix(1.25, topM, share) + (random() - 0.5) * 0.2,
          tip.z * share + (random() - 0.5) * 0.16,
        ],
        size + 0.05 * random(),
        pinks[Math.floor(random() * 3)]!,
      );
  }
  blossom(s, [0, 2.4, 0], 0.22, pinks[0]!);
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
/** A banner beside its pole, flat to riders who come along the road. */
function flag(
  s: Sculpt,
  at: { x: number; topM: number; widthM: number; lengthM: number; paint: string; trim: string },
): void {
  const { x, topM, widthM, lengthM, paint, trim } = at;
  // Sewn from three pieces, so that the colours meet in a crisp line.
  for (const [from, to, rows, colour] of [
    [0, 0.14, 1, trim],
    [0.14, 0.88, 5, paint],
    [0.88, 1, 1, trim],
  ] as const) {
    const down = (v: number) => mix(from, to, v);
    cloth(
      s,
      2,
      rows,
      (u, v) => [x, topM - down(v) * lengthM - u * 0.12, 0.06 + u * widthM],
      colour,
      (u, v) => u * (0.16 + down(v) * 0.12),
    );
  }
}

const strawStack: Builder = (s) => {
  s.add(
    lathe(
      [
        [-SINK_M, 1.05],
        [0.3, 1.16],
        [1.5, 1.2],
        [2.6, 0.92],
        [3.5, 0.42],
        [3.9, 0.1],
      ],
      { steps: 1, segments: 14 },
    ),
    // Trodden layers, darker towards the wet foot.
    (_x, y) => (y < 0.4 ? '#c08a35' : Math.round(y * 2.2) % 2 ? GOLD : GOLD_DARK),
  );
  s.add(post(0, 0, 4.4, 0.05), BAMBOO);
  s.add(ball(0.16, 0.12, 0.16, [0, 3.98, 0]), CANE_DARK);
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

const sheaves: Builder = (s, _thing, random) => {
  for (const [x, z, tall] of [
    [-0.55, 0.12, 1.15],
    [0.02, -0.12, 1.3],
    [0.56, 0.14, 1.1],
  ] as const) {
    const lean = (random() - 0.5) * 0.16;
    s.add(
      lathe(
        [
          [-0.1, 0.25],
          [0.4 * tall, 0.12],
          [0.72 * tall, 0.27],
          [0.88 * tall, 0.33],
          [tall, 0.2],
          [1.06 * tall, 0.03],
        ],
        { steps: 1, segments: 9 },
      )
        .rotateZ(lean)
        .translate(x, 0, z),
      (_x, y) => (y > 0.68 * tall ? GOLD : '#d3b45e'),
    );
    s.add(cylinder(0.145, 0.145, 0.09, 8).translate(x - lean * 0.4, 0.4 * tall, z), '#b5532f');
  }
};

/** Rice that still stands, its ears bent by their weight. */
const riceStand: Builder = (s, _thing, random) => {
  for (let i = 0; i < 7; i++)
    for (let j = 0; j < 3; j++) {
      const x = -1.44 + i * 0.48 + (random() - 0.5) * 0.14;
      const z = -0.44 + j * 0.42 + (random() - 0.5) * 0.1;
      const tall = 0.86 + random() * 0.24;
      const bend = 0.1 + random() * 0.1;
      const turn = random() * 6.3;
      const at = (y: number, out: number, r: number) =>
        ring(vec(Math.cos(turn) * out, y * tall, Math.sin(turn) * out), X_AXIS, Z_AXIS, r, r, {
          segments: 5,
        });
      const tuft = loft(
        [at(-0.12, 0, 0.09), at(0.55, 0, 0.15), at(0.86, bend * 0.5, 0.18), at(1.08, bend, 0.03)],
        { capStart: false, capEnd: false },
      );
      s.add(tuft.translate(x, 0, z), (_x, y) => (y < tall * 0.6 ? '#a9b45a' : GOLD), {
        cloth: { kind: SWAY.flutter, along: swing(tuft, tall) },
      });
    }
};
const swing = (geometry: BufferGeometry, tall: number): number[] => {
  const position = geometry.getAttribute('position');
  return Array.from(
    { length: position.count },
    (_, i) => Math.max(0, position.getY(i) / tall) ** 2 * 0.05,
  );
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
  brazier,
  'corn-baskets': cornBaskets,
  parasol,
  stool,
  'tea-table': teaTable,
  'kettle-stove': kettleStove,
  'thatch-roof': thatchRoof,
  kite,
  'tied-kite': tiedKite,
  'flower-tubs': flowerTubs,
  'porridge-stall': porridgeStall,
  'cake-stall': cakeStall,
  'goods-stall': goodsStall,
  'peach-tree': peachTree,
  'new-year-pole': newYearPole,
  'straw-stack': strawStack,
  'straw-fire': strawFire,
  sheaves,
  'rice-stand': riceStand,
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
): BufferGeometry {
  const s = new Sculpt();
  BUILDERS[thing.kind](s, thing, seeded(seed));
  const geometry = s.build().applyMatrix4(where);
  // Merging needs the same attributes everywhere, also on what no wind can move.
  if (!geometry.hasAttribute('cloth'))
    geometry.setAttribute(
      'cloth',
      new Float32BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 2), 2),
    );
  return geometry;
}
