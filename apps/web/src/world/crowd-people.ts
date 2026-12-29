import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  SphereGeometry,
  type Vector3,
} from 'three';
import { PAINT } from '../look/paint';
import {
  decal,
  ellipsoid,
  facing,
  loft,
  mix,
  oval,
  place,
  ring,
  smooth,
  tube,
  vec,
  X_AXIS,
  Z_AXIS,
  type LatheStation,
} from '../look/shapes';
import { CANE_DARK } from '../people/body';
import { faceZ, HEAD } from '../people/head';
import { Figure, type FigureStyle } from './figure';
import { JOINT, TINT } from './life-rig';

/**
 * People beside the road: the villagers of the cutscenes retold with about a thousand triangles,
 * so that a whole market fits into the frame. Everyday clothes only.
 */

export const HEAD_PIVOT_M = 1.36;
export const HIP_Y = 0.72;
export const FARMER_ARM_RAD = 0.7;
export const SITTER_ARM_RAD = 0.8;
export const SHOULDER_Y = 1.24;
export const SITTER_SHOULDER_Y = 0.88;
const SIDES = [-1, 1] as const;
const DEG = Math.PI / 180;

const cloth: FigureStyle = { tint: TINT.cloth };
const accent: FigureStyle = { tint: TINT.accent };
const skin: FigureStyle = { glow: -0.8 };
/** Shares of the cloth colour. */
const FULL = '#ffffff';
const SHADED = '#c9c3d2';
const CANE = '#d9a35c';

/** Open body of revolution: ends that nobody sees get no lid. */
export function shell(
  profile: readonly LatheStation[],
  segments: number,
  depth = 1,
): BufferGeometry {
  return loft(
    profile.map(([y, radius, radiusZ = radius * depth, z = 0]) =>
      ring(vec(0, y, z), X_AXIS, Z_AXIS, radius, radiusZ, { segments }),
    ),
    { capStart: false, capEnd: false },
  );
}

interface Hood {
  a: number;
  b: number;
  c: number;
  /** Lower edge as an angle from the crown in degrees; 0 looks forward. */
  edge(deg: number): number;
  around?: number;
  rows?: number;
}
/** Shell over the head: hair, scarf or cap. */
export function hood({ a, b, c, edge, around = 12, rows = 3 }: Hood): BufferGeometry {
  const position = [0, b, 0];
  const index: number[] = [];
  for (let i = 1; i <= rows; i++)
    for (let j = 0; j < around; j++) {
      const angle = (j / around) * Math.PI * 2 - Math.PI;
      const polar = (i / rows) * edge(Math.abs(angle) / DEG) * DEG;
      position.push(
        Math.sin(angle) * Math.sin(polar) * a,
        Math.cos(polar) * b,
        -Math.cos(angle) * Math.sin(polar) * c,
      );
    }
  for (let j = 0; j < around; j++) index.push(0, 1 + j, 1 + ((j + 1) % around));
  for (let i = 0; i < rows - 1; i++)
    for (let j = 0; j < around; j++) {
      const p = 1 + i * around + j;
      const q = 1 + i * around + ((j + 1) % around);
      index.push(p, p + around, q, q, p + around, q + around);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  return facing(geometry, index, vec(0, 0, 0), true);
}
export const shortHair = (deg: number) =>
  mix(50, 112, smooth(38, 100, deg)) + 34 * smooth(105, 160, deg);
export const longHair = (deg: number) =>
  mix(50, 128, smooth(38, 100, deg)) + 18 * smooth(110, 165, deg);
/** What a scarf leaves free; a whole head of hair would poke through its coarse shell. */
export const fringe = (deg: number) => mix(50, 24, smooth(40, 100, deg));

/** Hair of whoever wears the other outfit than the scarf, and the fringe under the scarf. */
function hair(f: Figure, put: OnHead, paint: string = PAINT.hair) {
  f.add(put(hood({ a: 0.442, b: 0.43, c: 0.425, edge: shortHair })), paint, { option: 2 });
  f.add(put(hood({ a: 0.417, b: 0.407, c: 0.402, edge: fringe, rows: 2 })), PAINT.hair, {
    option: 1,
  });
}

/** Puts shapes built round the skull of the near model onto a head at the given height. */
export type OnHead = (geometry: BufferGeometry) => BufferGeometry;
export const onHead =
  (y: number, z = 0, size = 0.86): OnHead =>
  (geometry) =>
    geometry.scale(size, size, size).translate(0, y, z);

/** A smiling face; the open mouth reads from much further away than a line. */
export function face(f: Figure, put: OnHead) {
  // The back of the skull is always covered.
  const front = new SphereGeometry(1, 9, 6, -0.75 * Math.PI, 1.5 * Math.PI).rotateY(-Math.PI / 2);
  const position = front.getAttribute('position');
  // Coarse hair would let the temples through.
  for (let i = 0; i < position.count; i++)
    if (position.getY(i) > 0.3 || position.getZ(i) > 0.1)
      position.setXYZ(i, position.getX(i) * 0.93, position.getY(i), position.getZ(i) * 0.95);
  f.add(put(front.scale(HEAD.a * 1.02, HEAD.b, HEAD.c)), PAINT.skin, skin);
  const lift = 0.016;
  for (const side of SIDES) {
    f.add(
      put(decal(side * 0.255, -0.165, oval(0.062, 0.042, 7), faceZ, lift, 1)),
      PAINT.blush,
      skin,
    );
    f.add(put(decal(side * 0.152, -0.07, oval(0.054, 0.08, 8), faceZ, lift, 1)), PAINT.ink);
    f.add(
      put(decal(side * 0.152 + 0.017, -0.04, oval(0.021, 0.024, 5), faceZ, lift + 0.006, 1)),
      FULL,
    );
  }
  const smile = Array.from({ length: 6 }, (_, i): [number, number] => {
    const t = Math.PI * (1 + i / 5);
    return [Math.cos(t) * 0.07, Math.sin(t) * 0.062 + 0.022];
  });
  f.add(put(decal(0, -0.212, smile, faceZ, lift, 1)), '#8a2c3c');
}

export function legs(f: Figure, trousers: string) {
  for (const side of SIDES) {
    f.on(side < 0 ? JOINT.legA : JOINT.legB, [side * 0.12, HIP_Y, 0]);
    const x = side * 0.12;
    f.add(
      shell(
        [
          [0.13, 0.092],
          [0.4, 0.098],
          [0.76, 0.118],
        ],
        7,
      ).translate(x, 0, 0),
      trousers,
    );
    shoe(f, x, -0.045);
  }
}
export function shoe(f: Figure, x: number, z: number, soleM = 0) {
  const step = (y: number, a: number, c: number) =>
    ring(vec(x, soleM + y, z), X_AXIS, Z_AXIS, a, c, { segments: 7, power: 2.4 });
  f.add(loft([step(0.04, 0.098, 0.158), step(0.13, 0.08, 0.125)], { capStart: false }), PAINT.ink);
  f.add(loft([step(0, 0.1, 0.16), step(0.045, 0.104, 0.165)], { capStart: false }), PAINT.cream);
}

export function arms(f: Figure, y: number, reach: number) {
  for (const side of SIDES) {
    f.on(side < 0 ? JOINT.armLeft : JOINT.armRight, [side * 0.27, y, 0]);
    const x = side * 0.28;
    const sleeve = [
      [0.085, 0.03],
      [0.02, 0.088],
      [-0.4 * reach, 0.076],
    ] as const;
    f.add(
      loft(
        sleeve.map(([dy, r]) => ring(vec(x, y + dy, 0), X_AXIS, Z_AXIS, r, r, { segments: 7 })),
        { capEnd: false },
      ),
      FULL,
      cloth,
    );
    f.add(
      shell(
        [
          [y - 0.43 * reach, 0.084],
          [y - 0.35 * reach, 0.086],
        ],
        7,
      ).translate(x, 0, 0),
      SHADED,
      cloth,
    );
    f.add(
      place(ellipsoid(0.07, 0.083, 0.064, 6, 4), { at: [x, y - 0.48 * reach, 0] }),
      PAINT.skin,
      skin,
    );
  }
}

/** Coat from its hem to the collar, with a button band and a bright shirt at the neck. */
export function coat(f: Figure, hemY: number, shoulderY: number) {
  const at = (share: number) => mix(hemY, shoulderY + 0.08, share);
  f.on(JOINT.body);
  f.add(
    shell(
      [
        [at(0.06), 0.25, 0.205],
        [at(0.5), 0.252, 0.212],
        [at(0.84), 0.222, 0.184],
        [at(1), 0.135, 0.125],
      ],
      12,
    ),
    FULL,
    cloth,
  );
  f.add(
    shell(
      [
        [at(0), 0.232, 0.19],
        [at(0.03), 0.26, 0.215],
        [at(0.14), 0.262, 0.219],
      ],
      12,
    ),
    SHADED,
    cloth,
  );
  f.add(
    new BoxGeometry(0.036, at(0.86) - at(0.06), 0.02)
      .rotateX(-0.03)
      .translate(0, (at(0.86) + at(0.06)) / 2, -0.208),
    PAINT.cream,
  );
  f.add(
    shell(
      [
        [at(0.93), 0.17],
        [at(1.02), 0.175],
        [at(1.09), 0.12],
      ],
      9,
    ),
    FULL,
    accent,
  );
}

/** Tied at the chin, with some hair showing in front. */
export function headscarf(f: Figure, put: OnHead) {
  f.add(
    put(
      hood({
        a: 0.44,
        b: 0.436,
        c: 0.43,
        edge: (deg) => mix(43, 128, smooth(26, 92, deg)) + 22 * smooth(110, 165, deg),
        around: 13,
        rows: 4,
      }),
    ),
    FULL,
    { ...accent, option: 1 },
  );
  for (const side of SIDES)
    f.add(
      put(
        place(ellipsoid(0.05, 0.085, 0.03, 5, 3), {
          at: [side * 0.055, -0.44, -0.27],
          turn: [0, 0, side * 0.6],
        }),
      ),
      SHADED,
      { ...accent, option: 1 },
    );
}
export function beret(f: Figure, put: OnHead, paint = '#2e3d6b') {
  f.add(
    put(
      place(
        shell(
          [
            [0, 0.4],
            [0.05, 0.45],
            [0.14, 0.45],
            [0.215, 0.1],
            [0.217, 0],
          ],
          12,
        ),
        { at: [0, 0.24, 0.01], turn: [-0.08, 0, -0.12] },
      ),
    ),
    paint,
    { option: 2 },
  );
}

function backBasket(f: Figure) {
  const z = 0.31;
  f.on(JOINT.body);
  f.add(
    shell(
      [
        [0.8, 0.02],
        [0.81, 0.125],
        [1.02, 0.155],
        [1.24, 0.195],
      ],
      10,
    ).translate(0, 0, z),
    CANE,
  );
  for (const [y, r] of [
    [0.95, 0.152],
    [1.22, 0.202],
  ] as const)
    f.add(
      shell(
        [
          [y - 0.022, r],
          [y + 0.022, r + 0.006],
        ],
        10,
      ).translate(0, 0, z),
      CANE_DARK,
    );
  for (const side of SIDES)
    f.add(
      tube(
        [
          vec(side * 0.1, 1.2, 0.17),
          vec(side * 0.16, 1.33, 0.02),
          vec(side * 0.175, 1.2, -0.17),
          vec(side * 0.225, 0.98, -0.12),
        ],
        0.026,
        { segments: 4, steps: 3, capSteps: 1, cap: 0.002 },
      ),
      CANE_DARK,
    );
  const leafy = place(ellipsoid(0.185, 0.05, 0.185, 8, 2), { at: [0, 1.235, z] });
  f.add(leafy, '#6fa35a');
  for (const [x, dz, height, paint] of [
    [-0.09, -0.04, 0.12, '#f2a9c6'],
    [0.08, -0.06, 0.16, '#fbe6ec'],
    [0, 0.08, 0.15, '#e27fa9'],
    [0.11, 0.07, 0.09, '#f2a9c6'],
  ] as const)
    f.add(place(ellipsoid(0.066, 0.056, 0.066, 5, 3), { at: [x, 1.2 + height, z + dz] }), paint, {
      option: 1,
    });
  for (const [x, dz, lean] of [
    [-0.08, -0.03, 0.3],
    [0.08, -0.02, -0.35],
    [0.01, 0.09, 0.05],
  ] as const)
    f.add(
      place(ellipsoid(0.046, 0.13, 0.046, 5, 4), { at: [x, 1.32, z + dz], turn: [0.1, 0, lean] }),
      PAINT.saffron,
      { option: 2 },
    );
}

export function walker(): BufferGeometry {
  const f = new Figure();
  legs(f, '#4a4f6b');
  coat(f, 0.68, SHOULDER_Y);
  arms(f, SHOULDER_Y, 1);
  backBasket(f);
  f.on(JOINT.head, [0, HEAD_PIVOT_M, 0]);
  const put = onHead(1.66);
  face(f, put);
  hair(f, put);
  headscarf(f, put);
  beret(f, put);
  return f.finish(-0.075);
}

/** Children have the biggest heads: a school bag, and buns or a sun cap. */
export function child(): BufferGeometry {
  const f = new Figure();
  legs(f, '#5b78b8');
  coat(f, 0.68, SHOULDER_Y);
  arms(f, SHOULDER_Y, 1);
  f.on(JOINT.body);
  f.add(place(ellipsoid(0.19, 0.24, 0.12, 7, 4), { at: [0, 1.04, 0.25] }), PAINT.bag);
  f.add(place(ellipsoid(0.13, 0.1, 0.06, 6, 3), { at: [0, 0.96, 0.34] }), PAINT.bagDark);
  for (const side of SIDES)
    f.add(
      place(new BoxGeometry(0.05, 0.36, 0.03), {
        at: [side * 0.15, 1.12, -0.197],
        turn: [0.16, 0, 0],
      }),
      PAINT.bagDark,
    );
  f.on(JOINT.head, [0, HEAD_PIVOT_M, 0]);
  const put = onHead(1.74, 0, 1.03);
  face(f, put);
  f.add(put(hood({ a: 0.444, b: 0.436, c: 0.428, edge: longHair })), PAINT.hair);
  for (const side of SIDES) {
    const [x, y] = [side * 0.3, 0.36] as const;
    f.add(put(place(ellipsoid(0.135, 0.13, 0.13, 7, 4), { at: [x, y, 0.05] })), PAINT.hair, {
      option: 1,
    });
    f.add(
      put(
        place(ellipsoid(0.105, 0.05, 0.105, 6, 3), {
          at: [x * 0.8, y * 0.8, 0.045],
          turn: [0, 0, side * -0.7],
        }),
      ),
      FULL,
      { ...accent, option: 1 },
    );
  }
  f.add(put(hood({ a: 0.47, b: 0.46, c: 0.455, edge: () => 72, rows: 2 })), FULL, {
    ...accent,
    option: 2,
  });
  f.add(
    put(place(ellipsoid(0.25, 0.028, 0.16, 8, 3), { at: [0, 0.17, -0.4], turn: [0.16, 0, 0] })),
    SHADED,
    { ...accent, option: 2 },
  );
  return f.finish();
}

/** Conical hat, seen by everybody who rides past a field. */
function strawHat(f: Figure, put: OnHead) {
  const straw = '#f6d98f';
  f.add(
    put(
      loft(
        [
          [0.12, 0.57],
          [0.15, 0.585],
          [0.37, 0.33],
          [0.54, 0.02],
        ].map(([y, r]) => ring(vec(0, y!, 0.01), X_AXIS, Z_AXIS, r!, r!, { segments: 13 })),
      ),
    ),
    (_x, y) => (y < 1.76 ? '#dcb263' : straw),
  );
}

export function farmer(): BufferGeometry {
  const f = new Figure();
  legs(f, '#4f5a78');
  coat(f, 0.68, SHOULDER_Y);
  arms(f, SHOULDER_Y, 1);
  f.on(JOINT.head, [0, HEAD_PIVOT_M, 0]);
  const put = onHead(1.64);
  face(f, put);
  hair(f, put);
  headscarf(f, put);
  strawHat(f, put);
  // The hoe stands on the ground when the arm rests at FARMER_ARM_RAD.
  f.on(JOINT.armLeft, [-0.27, SHOULDER_Y, 0], FARMER_ARM_RAD);
  f.add(
    tube([vec(-0.29, 1.47, -0.25), vec(-0.29, 0.1, -0.415)], 0.026, {
      segments: 5,
      steps: 2,
      capSteps: 1,
    }),
    PAINT.wood,
  );
  f.add(
    place(new BoxGeometry(0.2, 0.05, 0.17), { at: [-0.29, 0.1, -0.45], turn: [-0.5, 0, 0] }),
    PAINT.steel,
  );
  return f.finish(0.04);
}

/** Knees bent on a low plastic stool. */
export function seat(f: Figure, trousers: string) {
  f.add(
    shell(
      [
        [0, 0.17, 0.17, 0.06],
        [0.24, 0.14, 0.14, 0.06],
        [0.29, 0.18, 0.18, 0.06],
        [0.3, 0.01, 0.01, 0.06],
      ],
      8,
    ),
    FULL,
    accent,
  );
  for (const side of SIDES) {
    const points: Vector3[] = [
      vec(side * 0.11, 0.4, 0.02),
      vec(side * 0.14, 0.42, -0.25),
      vec(side * 0.14, 0.12, -0.27),
    ];
    f.add(tube(points, [0.12, 0.105, 0.09], { segments: 6, steps: 3, capSteps: 1 }), trousers);
    shoe(f, side * 0.14, -0.31);
  }
}

/** On a low plastic stool with a cup of tea, as in front of every noodle shop. */
export function sitter(): BufferGeometry {
  const f = new Figure();
  seat(f, '#4a4f6b');
  coat(f, 0.33, SITTER_SHOULDER_Y);
  arms(f, SITTER_SHOULDER_Y, 0.85);
  f.on(JOINT.armLeft, [-0.27, SITTER_SHOULDER_Y, 0], SITTER_ARM_RAD);
  f.add(
    shell(
      [
        [0.61, 0.01],
        [0.615, 0.042],
        [0.71, 0.058],
      ],
      7,
    ).translate(-0.27, 0, -0.31),
    PAINT.cream,
  );
  f.on(JOINT.head, [0, 0.99, 0.03]);
  const put = onHead(1.3, 0.03);
  face(f, put);
  // Grandfather plays the other part.
  const silver = '#e9e4da';
  hair(f, put, silver);
  headscarf(f, put);
  beret(f, put);
  f.add(
    put(place(ellipsoid(0.075, 0.12, 0.05, 6, 4), { at: [0, -0.4, -0.27], turn: [0.2, 0, 0] })),
    silver,
    { option: 2 },
  );
  return f.finish(0.05);
}
