import type { VehicleKind } from '@phuot/shared';
import { BoxGeometry, CircleGeometry, PlaneGeometry } from 'three';
import type { BufferGeometry } from 'three';
import { PAINT } from '../look/paint';
import {
  cylinder,
  ellipsoid,
  loft,
  place,
  ring,
  roundedBox,
  tube,
  vec,
  X_AXIS,
  Y_AXIS,
  Z_AXIS,
  type Triple,
} from '../look/shapes';
import { VILLAGE } from '../look/village';
import { face, hood, onHead, shell, shoe, shortHair } from './crowd-people';
import { Figure, type FigureStyle } from './figure';
import { JOINT, TINT } from './life-rig';

/** The other traffic: the player's bike and people retold with few enough triangles for six. */
const FULL = '#ffffff';
/** Shares of a painted colour: the shaded partner and the darkest folds. */
const SHADED = '#c9c3d2';
const GLASS = '#9fd3e6';
const DARK_GLASS = '#3b4468';
const TROUSERS = '#4a4f6b';
const LEAF = '#7fae58';
const paint: FigureStyle = { tint: TINT.cloth };
const trim: FigureStyle = { tint: TINT.accent };
const skin: FigureStyle = { glow: -0.8 };
const lit = (glow: number): FigureStyle => ({ glow });
const SIDES = [-1, 1] as const;
const HALF_TURN = Math.PI / 2;

const box = (size: Triple, at: Triple, turn: Triple = [0, 0, 0]): BufferGeometry =>
  place(new BoxGeometry(...size), { at, turn });
const block = (size: Triple, at: Triple, radius: number): BufferGeometry =>
  place(roundedBox(...size, radius, 1), { at });
/** A flat face; without a turn it looks backwards, towards whoever rides behind. */
const pane = (w: number, h: number, at: Triple, turn: Triple = [0, 0, 0]): BufferGeometry =>
  place(new PlaneGeometry(w, h), { at, turn });
const disc = (r: number, at: Triple, turn: Triple, sides = 8): BufferGeometry =>
  place(new CircleGeometry(r, sides), { at, turn });
const FORWARD: Triple = [0, Math.PI, 0];
const sideways = (side: number): Triple => [0, side * HALF_TURN, 0];

/** Rolls with the distance driven: wheels borrow the joint that swings a leg. */
function wheel(f: Figure, at: Triple, radiusM: number, widthM: number, outer: readonly number[]) {
  const [x, y, z] = at;
  f.on(JOINT.legA, at);
  const half = widthM / 2;
  const segments = radiusM > 0.4 ? 12 : 10;
  const tread = [
    [-half, 0.88],
    [0, 1],
    [half, 0.88],
  ] as const;
  f.add(
    loft(
      tread.map(([dx, share]) =>
        ring(vec(x + dx, y, z), Y_AXIS, Z_AXIS, radiusM * share, radiusM * share, { segments }),
      ),
      { capStart: false, capEnd: false },
    ),
    PAINT.tire,
  );
  for (const side of outer) {
    const out = x + side * half;
    f.add(disc(radiusM * 0.89, [out, y, z], sideways(side), segments), PAINT.tire);
    f.add(disc(radiusM * 0.58, [out + side * 0.008, y, z], sideways(side), 9), PAINT.chrome);
    // Without a pattern nobody could see the hub turn.
    for (const turn of [0, HALF_TURN])
      f.add(
        pane(
          radiusM * 1.0,
          radiusM * 0.17,
          [out + side * 0.016, y, z],
          [turn, side * HALF_TURN, 0],
        ),
        PAINT.rim,
      );
  }
  f.on(JOINT.body);
}

function motorbike(): BufferGeometry {
  const f = new Figure();
  for (const z of [-0.63, 0.63]) wheel(f, [0, 0.33, z], 0.33, 0.12, SIDES);
  // One sweeping body from the tail over the low step to the shield, as on the player's bike.
  const body = [
    [0.93, 0.84, 0.05, 0.035],
    [0.7, 0.8, 0.125, 0.085],
    [0.3, 0.73, 0.155, 0.13],
    [-0.08, 0.6, 0.125, 0.1],
    [-0.36, 0.6, 0.1, 0.09],
  ] as const;
  f.add(
    loft(body.map(([z, y, a, b]) => ring(vec(0, y, z), X_AXIS, Y_AXIS, a, b, { segments: 8 }))),
    FULL,
    trim,
  );
  const shield = [
    [0.44, -0.31, 0.12],
    [0.68, -0.38, 0.215],
    [0.95, -0.46, 0.2],
    [1.13, -0.52, 0.12],
  ] as const;
  f.add(
    loft(shield.map(([y, z, a]) => ring(vec(0, y, z), X_AXIS, Z_AXIS, a, 0.06, { segments: 8 }))),
    FULL,
    trim,
  );
  f.add(box([0.19, 0.24, 0.4], [0, 0.45, 0.06]), PAINT.steel);
  const seat = [
    [-0.16, 0.86, 0.1],
    [0.1, 0.92, 0.15],
    [0.62, 0.95, 0.13],
    [0.8, 0.94, 0.07],
  ] as const;
  f.add(
    loft(seat.map(([z, y, a]) => ring(vec(0, y, z), X_AXIS, Y_AXIS, a, 0.055, { segments: 7 }))),
    PAINT.ink,
  );
  // Mudguard and fork.
  f.add(
    tube([vec(0, 0.52, -0.94), vec(0, 0.71, -0.72), vec(0, 0.66, -0.42)], [0.05, 0.085, 0.06], {
      steps: 3,
      segments: 6,
      capSteps: 1,
    }),
    FULL,
    trim,
  );
  for (const side of SIDES)
    f.add(box([0.035, 0.6, 0.045], [side * 0.085, 0.6, -0.57], [-0.22, 0, 0]), PAINT.chrome);
  f.add(place(ellipsoid(0.135, 0.125, 0.12, 8, 4), { at: [0, 1.1, -0.6] }), FULL, trim);
  f.add(disc(0.09, [0, 1.1, -0.725], FORWARD, 9), PAINT.headlight, lit(1));
  f.add(
    tube([vec(-0.36, 1.2, -0.42), vec(0, 1.19, -0.55), vec(0.36, 1.2, -0.42)], 0.03, {
      steps: 2,
      segments: 5,
      capSteps: 1,
    }),
    PAINT.ink,
  );
  for (const side of SIDES) {
    f.add(box([0.018, 0.24, 0.018], [side * 0.27, 1.31, -0.48], [0, 0, -side * 0.2]), PAINT.ink);
    f.add(disc(0.075, [side * 0.3, 1.44, -0.465], [0, 0, 0]), PAINT.mirror);
    f.add(disc(0.085, [side * 0.3, 1.44, -0.475], FORWARD), PAINT.ink);
    f.add(disc(0.035, [side * 0.15, 0.86, 0.945], [0, 0, 0], 6), PAINT.amber, lit(0.2));
  }
  f.add(box([0.19, 0.08, 0.05], [0, 0.86, 0.945]), PAINT.tailLight, lit(0.5));
  f.add(pane(0.24, 0.17, [0, 0.67, 0.965]), PAINT.cream);
  f.add(pane(0.24, 0.17, [0, 0.67, 0.96], FORWARD), PAINT.ink);
  f.add(
    place(cylinder(0.05, 0.065, 0.62, 7), { at: [0.19, 0.4, 0.5], turn: [HALF_TURN - 0.12, 0, 0] }),
    PAINT.chrome,
  );
  bikeRider(f);

  // What people really carry home on the back seat.
  for (const side of SIDES) {
    f.add(
      shell(
        [
          [0.72, 0.09],
          [0.725, 0.1],
          [1.12, 0.145],
        ],
        8,
      ).translate(side * 0.25, 0, 0.62),
      '#d9a35c',
      { option: 1 },
    );
    f.add(
      place(ellipsoid(0.135, 0.12, 0.135, 6, 3), { at: [side * 0.25, 1.14, 0.62] }),
      side < 0 ? LEAF : VILLAGE.corn,
      { option: 1 },
    );
  }
  f.add(box([0.5, 0.045, 0.06], [0, 1.08, 0.62]), PAINT.wood, { option: 1 });
  for (const [size, y, color] of [
    [0.36, 1.14, '#f0dcb8'],
    [0.31, 1.38, '#e2c394'],
  ] as const)
    f.add(place(ellipsoid(size, 0.15, 0.25, 7, 4), { at: [0, y, 0.65] }), color, { option: 2 });
  f.add(box([0.045, 0.52, 0.46], [0, 1.25, 0.65]), '#e4573d', { option: 2 });
  f.add(
    shell(
      [
        [1.02, 0.13],
        [1.03, 0.14],
        [1.62, 0.215],
      ],
      9,
    ).translate(0, 0, 0.5),
    '#d9a35c',
    { option: 3 },
  );
  f.add(place(ellipsoid(0.19, 0.13, 0.19, 7, 3), { at: [0, 1.63, 0.5] }), LEAF, { option: 3 });
  return f.finish();
}

/** Somebody riding: the coat takes the paint, the helmet matches the bike. */
function bikeRider(f: Figure) {
  const z = 0.1;
  f.add(
    shell(
      [
        [0.94, 0.2, 0.17],
        [1.0, 0.235, 0.2],
        [1.25, 0.235, 0.195],
        [1.45, 0.2, 0.165],
        [1.56, 0.11, 0.1],
      ],
      10,
    ).translate(0, 0, z),
    (_x, y) => (y < 1.02 ? SHADED : FULL),
    paint,
  );
  for (const side of SIDES) {
    const leg = [
      vec(side * 0.12, 0.99, 0.12),
      vec(side * 0.21, 0.9, -0.24),
      vec(side * 0.2, 0.5, -0.12),
    ];
    f.add(tube(leg, [0.11, 0.1, 0.075], { steps: 4, segments: 6, capSteps: 1 }), TROUSERS);
    shoe(f, side * 0.2, -0.17, 0.38);
    const arm = [
      vec(side * 0.22, 1.44, z),
      vec(side * 0.32, 1.27, -0.12),
      vec(side * 0.31, 1.23, -0.38),
    ];
    f.add(tube(arm, [0.085, 0.075, 0.066], { steps: 3, segments: 6, capSteps: 1 }), FULL, paint);
    f.add(
      place(ellipsoid(0.06, 0.06, 0.07, 6, 3), { at: [side * 0.32, 1.225, -0.44] }),
      PAINT.skin,
      skin,
    );
  }
  const put = onHead(1.86, 0.03, 0.78);
  face(f, put);
  f.add(
    put(
      hood({
        a: 0.475,
        b: 0.475,
        c: 0.48,
        edge: (deg) => 74 + 44 * Math.min(1, Math.max(0, (deg - 55) / 40)),
      }),
    ),
    (x) => (Math.abs(x) < 0.05 ? '#fff6e3' : FULL),
    trim,
  );
  f.add(
    put(place(cylinder(0.3, 0.42, 0.035, 7), { at: [0, 0.16, -0.32], turn: [0.12, 0, 0] })),
    PAINT.ink,
  );
}

/** A driver behind an open windscreen: glass would hide the friendliest part of the lorry. */
function driver(f: Figure, x: number, y: number, z: number, coat: string) {
  f.add(
    shell(
      [
        [y - 0.75, 0.24, 0.19],
        [y - 0.42, 0.22, 0.17],
        [y - 0.28, 0.1, 0.1],
      ],
      8,
    ).translate(x, 0, z),
    coat,
  );
  f.add(
    place(cylinder(0.24, 0.24, 0.035, 9), { at: [x, y - 0.46, z - 0.36], turn: [1.0, 0, 0] }),
    PAINT.ink,
  );
  for (const side of SIDES)
    f.add(
      place(ellipsoid(0.065, 0.065, 0.065, 6, 3), { at: [x + side * 0.2, y - 0.4, z - 0.42] }),
      PAINT.skin,
      skin,
    );
  const put = (geometry: BufferGeometry) => onHead(y, z, 0.68)(geometry).translate(x, 0, 0);
  face(f, put);
  f.add(put(hood({ a: 0.445, b: 0.435, c: 0.43, edge: shortHair })), PAINT.hair);
}

/** Grille, bumper and lamps shared by the big vehicles; `z` is the front of the cab. */
function nose(f: Figure, halfWidthM: number, z: number) {
  f.add(box([halfWidthM * 1.05, 0.3, 0.05], [0, 1.1, z - 0.02]), PAINT.ink);
  for (const y of [1.03, 1.12, 1.21])
    f.add(pane(halfWidthM * 0.95, 0.035, [0, y, z - 0.048], FORWARD), PAINT.chrome);
  f.add(box([halfWidthM * 1.92, 0.24, 0.16], [0, 0.66, z - 0.01]), PAINT.cream);
  f.add(pane(0.5, 0.15, [0, 0.66, z - 0.095], FORWARD), VILLAGE.corn);
  for (const side of SIDES) {
    const x = side * halfWidthM * 0.76;
    f.add(disc(0.21, [x, 1.12, z - 0.03], FORWARD, 11), PAINT.chrome);
    f.add(disc(0.155, [x, 1.12, z - 0.05], FORWARD, 10), PAINT.headlight, lit(1));
    f.add(pane(0.17, 0.08, [x, 0.86, z - 0.035], FORWARD), PAINT.amber, lit(0.2));
  }
}
/** Dark half-moon above a wheel. */
const arch = (radiusM: number, side: number, x: number, z: number): BufferGeometry =>
  place(new CircleGeometry(radiusM, 9, 0, Math.PI), {
    at: [side * x, 0.52, z],
    turn: sideways(side),
  });

function truck(): BufferGeometry {
  const f = new Figure();
  for (const side of SIDES)
    for (const z of [-2.1, 1.85]) wheel(f, [side * 0.87, 0.48, z], 0.48, 0.36, [side]);
  f.add(box([0.9, 0.22, 5.3], [0, 0.72, 0.35]), PAINT.ink);
  f.add(
    place(cylinder(0.2, 0.2, 0.9, 7), { at: [-0.72, 0.66, 0.1], turn: [HALF_TURN, 0, 0] }),
    PAINT.chrome,
  );

  f.add(block([2.08, 0.86, 1.68], [0, 1.18, -2.27], 0.16), FULL, paint);
  f.add(box([2.1, 0.09, 1.5], [0, 1.47, -2.25]), FULL, trim);
  for (const side of SIDES) f.add(arch(0.62, side, 1.045, -2.1), PAINT.ink);
  f.add(box([2, 1, 0.12], [0, 2.08, -1.53]), DARK_GLASS);
  f.add(block([2.12, 0.27, 1.76], [0, 2.63, -2.27], 0.13), FULL, paint);
  for (const side of SIDES) {
    f.add(box([0.11, 1.02, 0.11], [side * 0.96, 2.08, -3.03], [0.03, 0, 0]), FULL, paint);
    f.add(box([0.12, 1, 0.3], [side * 0.96, 2.08, -1.62]), FULL, paint);
    f.add(box([0.075, 0.36, 0.13], [side * 1.058, 2.02, -3.0]), PAINT.ink);
    f.add(pane(0.22, 0.05, [side * 1.045, 1.3, -1.75], sideways(side)), PAINT.chrome);
  }
  f.add(box([1.94, 0.16, 0.12], [0, 2.52, -3.1]), FULL, trim);
  driver(f, -0.45, 2.06, -2.2, '#4fa3cf');
  nose(f, 1.06, -3.08);

  f.add(box([2.12, 0.14, 4.46], [0, 0.98, 0.87]), VILLAGE.frame);
  for (const y of [1.2, 1.48, 1.76]) {
    for (const side of SIDES) f.add(box([0.05, 0.21, 4.36], [side * 1.05, y, 0.87]), FULL, trim);
    for (const z of [-1.3, 3.04]) f.add(box([2.02, 0.21, 0.06], [0, y, z]), FULL, trim);
  }
  for (const side of SIDES) {
    for (const z of [-1.3, 0.15, 1.6, 3.04])
      f.add(pane(0.13, 0.94, [side * 1.092, 1.45, z], sideways(side)), VILLAGE.frame);
    f.add(box([0.3, 0.15, 0.08], [side * 0.85, 0.8, 3.08]), PAINT.tailLight, lit(0.4));
  }
  f.add(pane(0.5, 0.16, [0, 0.78, 3.11]), VILLAGE.corn);

  // Corn sacks from the terraces.
  for (const [i, z] of [-0.6, 0.75, 2.1].entries())
    for (const side of SIDES)
      f.add(
        place(ellipsoid(0.54, 0.5, 0.72, 7, 4), { at: [side * 0.49, 1.52, z] }),
        (i + (side > 0 ? 1 : 0)) % 2 ? '#f0dcb8' : '#e2c394',
        { option: 1 },
      );
  for (const z of [0.1, 1.5])
    f.add(place(ellipsoid(0.62, 0.38, 0.66, 7, 4), { at: [0, 2.06, z] }), '#f7e8c8', { option: 1 });
  // Fresh bamboo, a little longer than tidy.
  for (const [x, y, tone] of [
    [-0.72, 1.3, LEAF],
    [0.72, 1.3, '#9cc46a'],
    [-0.48, 1.62, '#9cc46a'],
    [0, 1.62, LEAF],
    [0.48, 1.62, '#8db95f'],
    [-0.24, 2.0, LEAF],
    [0.24, 2.0, '#9cc46a'],
  ] as const)
    f.add(
      place(cylinder(0.21, 0.23, 4.25, 6), { at: [x, y, 0.85], turn: [HALF_TURN, 0, 0] }),
      tone,
      { option: 2 },
    );
  for (const z of [-0.4, 2.1]) f.add(box([1.9, 1, 0.08], [0, 1.72, z]), '#e4573d', { option: 2 });
  // The canvas hood over the bows.
  const canvas = [-1.31, 0.87, 3.05].map((z, i) =>
    ring(vec(0, 1.84, z), X_AXIS, Y_AXIS, 1.02, i === 1 ? 0.8 : 0.77, { segments: 12, power: 2.8 }),
  );
  f.add(loft(canvas), '#6fa58d', { option: 3 });
  for (const z of [-0.2, 1.9])
    f.add(
      loft(
        [-0.05, 0.05].map((dz) =>
          ring(vec(0, 1.84, z + dz), X_AXIS, Y_AXIS, 1.035, 0.82, { segments: 12, power: 2.8 }),
        ),
        { capStart: false, capEnd: false },
      ),
      '#4e8570',
      { option: 3 },
    );
  return f.finish();
}

function coach(): BufferGeometry {
  const f = new Figure();
  for (const side of SIDES)
    for (const z of [-2.65, 2.55]) wheel(f, [side * 0.98, 0.5, z], 0.5, 0.36, [side]);
  f.add(box([2.1, 0.3, 8.5], [0, 0.62, 0]), PAINT.ink);
  f.add(block([2.34, 0.92, 8.88], [0, 1.18, 0], 0.17), FULL, paint);
  f.add(box([2.37, 0.2, 8.6], [0, 1.46, 0]), FULL, trim);
  f.add(box([2.36, 0.06, 8.6], [0, 1.28, 0]), PAINT.cream);
  for (const side of SIDES)
    for (const z of [-2.65, 2.55]) f.add(arch(0.65, side, 1.192, z), PAINT.ink);
  // Windows as one band; the driver's end stays open like the lorry's.
  f.add(box([2.22, 0.94, 7.8], [0, 2.05, 0.5]), GLASS, lit(0.45));
  f.add(box([2.2, 0.94, 0.05], [0, 2.05, -3.42]), DARK_GLASS);
  for (const side of SIDES) {
    for (const [z, width] of [
      [-3.3, 0.2],
      [-1.9, 0.13],
      [-0.5, 0.13],
      [0.9, 0.13],
      [2.3, 0.13],
      [4.2, 0.45],
    ] as const)
      f.add(pane(width, 0.94, [side * 1.13, 2.05, z], sideways(side)), FULL, paint);
    f.add(box([0.12, 0.96, 0.14], [side * 1.08, 2.05, -4.3]), FULL, paint);
    f.add(box([0.075, 0.44, 0.14], [side * 1.15, 1.98, -4.36]), PAINT.ink);
    // Travellers leaning on the glass.
    for (const [z, tone] of [
      [-1.2, PAINT.hair],
      [1.6, side < 0 ? '#e4573d' : PAINT.hair],
    ] as const) {
      f.add(disc(0.25, [side * 1.14, 1.93, z], sideways(side), 9), PAINT.skin, skin);
      f.add(
        place(new CircleGeometry(0.29, 9, 0, Math.PI), {
          at: [side * 1.145, 1.97, z],
          turn: sideways(side),
        }),
        tone,
      );
      for (const eye of [-0.09, 0.09])
        f.add(disc(0.035, [side * 1.15, 1.9, z + eye], sideways(side), 5), PAINT.ink);
    }
  }
  f.add(box([2.2, 0.94, 0.08], [0, 2.05, 4.38]), FULL, paint);
  f.add(pane(1.6, 0.6, [0, 2.1, 4.435]), GLASS, lit(0.45));
  f.add(block([2.36, 0.36, 8.88], [0, 2.67, 0], 0.17), FULL, paint);
  f.add(box([1.5, 0.24, 0.08], [0, 2.63, -4.43]), PAINT.cream);
  f.add(pane(1.2, 0.08, [0, 2.63, -4.478], FORWARD), FULL, trim);
  f.add(pane(0.72, 1.5, [1.192, 1.75, -3.78], sideways(1)), DARK_GLASS);
  driver(f, -0.55, 2.04, -3.75, '#fff6e3');
  nose(f, 1.14, -4.4);
  for (const side of SIDES)
    f.add(box([0.28, 0.3, 0.08], [side * 0.92, 1.12, 4.44]), PAINT.tailLight, lit(0.4));
  f.add(pane(0.5, 0.16, [0, 0.8, 4.455]), VILLAGE.corn);

  // Roof luggage: every trip home is also a delivery.
  for (const side of SIDES) f.add(box([0.05, 0.06, 5.6], [side * 0.9, 2.98, 0.6]), PAINT.chrome);
  for (const z of [-2.1, 0.6, 3.3]) f.add(box([1.84, 0.06, 0.06], [0, 2.94, z]), PAINT.chrome);
  f.add(box([1.5, 0.44, 1.7], [0, 3.14, -0.6]), FULL, { ...trim, option: 1 });
  f.add(box([1.54, 0.46, 0.08], [0, 3.15, -0.6]), PAINT.cream, { option: 1 });
  f.add(place(ellipsoid(0.64, 0.3, 0.6, 8, 5), { at: [0.1, 3.1, 1.3] }), '#e2c394', { option: 1 });
  f.add(box([0.9, 0.3, 0.7], [-0.3, 3.06, 2.5]), '#d9a35c', { option: 1 });
  for (const [x, z] of [
    [-0.45, -1.2],
    [0.4, -0.9],
    [-0.2, 0.1],
  ] as const) {
    f.add(
      shell(
        [
          [2.92, 0.24],
          [3.3, 0.34],
        ],
        8,
      ).translate(x, 0, z),
      '#d9a35c',
      { option: 2 },
    );
    f.add(place(ellipsoid(0.31, 0.15, 0.31, 7, 4), { at: [x, 3.32, z] }), LEAF, { option: 2 });
  }
  f.add(
    place(cylinder(0.25, 0.25, 1.6, 8), { at: [0, 3.12, 1.7], turn: [0, 0, HALF_TURN] }),
    '#eba6bf',
    { option: 2 },
  );
  f.add(box([1.3, 0.2, 1.5], [0, 3.0, 0.9]), PAINT.cream, { option: 3 });
  f.add(box([0.9, 0.06, 1], [0, 3.11, 0.9]), PAINT.chrome, { option: 3 });
  return f.finish();
}

interface VehicleModelSpec {
  build(): BufferGeometry;
  wheelRadiusM: number;
  /** Distances from the centre to the axles, forward positive. */
  frontAxleM: number;
  rearAxleM: number;
  heightM: number;
  /** Radius of the sphere round the whole vehicle, for culling. */
  reachM: number;
  /** Lamp centres in model space, forward is -z; each entry stands for both sides when x > 0. */
  headlight: Triple;
  tailLight: Triple;
  leans: boolean;
  paints: readonly string[];
  trims: readonly string[];
}

export const vehicleModels: Record<VehicleKind, VehicleModelSpec> = {
  motorbike: {
    build: motorbike,
    wheelRadiusM: 0.33,
    frontAxleM: 0.63,
    rearAxleM: -0.63,
    heightM: 2.3,
    reachM: 1.6,
    headlight: [0, 1.1, -0.78],
    tailLight: [0, 0.86, 0.96],
    leans: true,
    // Jacket, then bike and helmet.
    paints: ['#3e5590', '#e8705c', '#5b9c78', '#f0b232', '#8a5fae', '#4fa3cf'],
    trims: ['#e2483d', '#2fa68c', '#f5b83d', '#4a63c0', '#ee7f63'],
  },
  truck: {
    build: truck,
    wheelRadiusM: 0.48,
    frontAxleM: 2.1,
    rearAxleM: -1.85,
    heightM: 2.8,
    reachM: 3.8,
    headlight: [0.81, 1.12, -3.2],
    tailLight: [0.85, 0.8, 3.16],
    leans: false,
    paints: ['#3f7fc4', '#3fa583', '#e4573d', '#f5b83d'],
    trims: ['#fff6e3', '#86c9ac', '#ffd98a', '#cdd3e0'],
  },
  coach: {
    build: coach,
    wheelRadiusM: 0.5,
    frontAxleM: 2.65,
    rearAxleM: -2.55,
    heightM: 3.4,
    reachM: 5,
    headlight: [0.87, 1.12, -4.5],
    tailLight: [0.95, 1.12, 4.52],
    leans: false,
    paints: ['#fff6e3', '#ffc53d', '#86c9ac', '#f2977c'],
    trims: ['#e4573d', '#3f7fc4', '#2fa68c'],
  },
};
