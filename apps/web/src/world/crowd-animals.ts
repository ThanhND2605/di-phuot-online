import type { BufferGeometry } from 'three';
import { PAINT } from '../look/paint';
import {
  domed,
  ellipsoid,
  loft,
  mix,
  place,
  ring,
  tube,
  vec,
  X_AXIS,
  Y_AXIS,
  Z_AXIS,
  type Triple,
} from '../look/shapes';
import { Figure, type FigureStyle } from './figure';
import { JOINT, TINT } from './life-rig';

/** Animals of the road. The coat colour comes from each body; everything else is painted here. */

const coat: FigureStyle = { tint: TINT.cloth };
const plume: FigureStyle = { tint: TINT.accent };
const FULL = '#ffffff';
const SHADED = '#c6bfcc';
const SIDES = [-1, 1] as const;

type Station = readonly [z: number, y: number, halfWidth: number, up: number, down?: number];
/** Rounded body along Z, from head to tail or the other way round. */
function trunk(
  stations: readonly Station[],
  segments: number,
  [start, end]: readonly [number, number],
): BufferGeometry {
  return loft(
    domed(
      stations.map(([z, y, halfWidth, up, down = up]) =>
        ring(vec(0, y, z), X_AXIS, Y_AXIS, halfWidth, up, { segments, below: down }),
      ),
      start,
      end,
      1,
    ),
  );
}

interface LegSpec {
  hipY: number;
  spread: number;
  front: number;
  back: number;
  /** Radius at the hip and at the ankle. */
  thick: readonly [number, number];
  hoof: string;
  hoofM: number;
  sides?: number;
}
/** Diagonal pairs share a joint, which is how four-legged animals really walk. */
function fourLegs(
  f: Figure,
  { hipY, spread, front, back, thick, hoof, hoofM, sides = 6 }: LegSpec,
) {
  for (const side of SIDES)
    for (const z of [front, back]) {
      const x = side * spread;
      const pairA = side < 0 === (z === front);
      f.on(pairA ? JOINT.legA : JOINT.legB, [x, hipY, z]);
      const at = (y: number, r: number, dz = 0) =>
        ring(vec(x, y, z + dz), X_AXIS, Z_AXIS, r, r, { segments: sides });
      const knee = mix(hoofM, hipY, 0.45);
      const open = { capStart: false, capEnd: false };
      f.add(
        loft([at(hipY + thick[0], thick[0]), at(knee, thick[1] * 1.1), at(hoofM, thick[1])], open),
        (_x, y) => (y > knee ? FULL : SHADED),
        coat,
      );
      f.add(loft([at(hoofM + 0.005, thick[1] * 1.12), at(0, thick[1] * 1.3, -0.01)], open), hoof);
    }
}

/** Dark eye with a spark, on both sides of a head. */
function eyes(f: Figure, [x, y, z]: Triple, size: number) {
  for (const side of SIDES) {
    f.add(
      place(ellipsoid(size * 0.6, size, size * 0.85, 6, 4), { at: [side * x, y, z] }),
      PAINT.ink,
    );
    f.add(
      place(ellipsoid(size * 0.3, size * 0.34, size * 0.34, 4, 2), {
        at: [side * (x + size * 0.45), y + size * 0.4, z - size * 0.4],
      }),
      FULL,
    );
  }
}

/** Leaf-shaped ears that stand out sideways. */
function ears(f: Figure, at: Triple, reach: Triple, droop: number, style: FigureStyle = coat) {
  for (const side of SIDES)
    f.add(
      place(ellipsoid(reach[0], reach[1], reach[2], 6, 4), {
        at: [side * at[0], at[1], at[2]],
        turn: [0, side * 0.35, side * -droop],
      }),
      (x) => (Math.abs(x) > at[0] ? SHADED : FULL),
      style,
    );
}

export function buffalo(): BufferGeometry {
  const f = new Figure();
  const dark = '#3a3340';
  fourLegs(f, {
    hipY: 0.62,
    spread: 0.23,
    front: -0.4,
    back: 0.5,
    thick: [0.14, 0.095],
    hoof: dark,
    hoofM: 0.12,
  });
  f.on(JOINT.body);
  f.add(
    trunk(
      [
        [0.74, 0.98, 0.27, 0.27],
        [0.45, 0.97, 0.39, 0.35, 0.36],
        [0.0, 0.94, 0.43, 0.38, 0.41],
        [-0.36, 1.0, 0.38, 0.41, 0.4],
        [-0.62, 1.06, 0.25, 0.29, 0.32],
      ],
      11,
      [0.12, 0.08],
    ),
    (_x, y) => (y < 0.72 ? SHADED : FULL),
    coat,
  );
  f.on(JOINT.tail, [0, 1.12, 0.8]);
  f.add(
    tube([vec(0, 1.12, 0.8), vec(0, 0.9, 0.88), vec(0, 0.62, 0.86)], [0.04, 0.026, 0.022], {
      segments: 5,
      steps: 3,
      capSteps: 1,
    }),
    SHADED,
    coat,
  );
  f.add(place(ellipsoid(0.05, 0.11, 0.05, 5, 4), { at: [0, 0.55, 0.855] }), dark);
  f.on(JOINT.head, [0, 1.1, -0.55]);
  f.add(
    trunk(
      [
        [-0.5, 1.1, 0.22, 0.24],
        [-0.72, 1.18, 0.235, 0.2, 0.24],
        [-0.92, 1.12, 0.18, 0.17, 0.18],
      ],
      9,
      [0, 0.06],
    ),
    FULL,
    coat,
  );
  f.add(
    trunk(
      [
        [-0.9, 1.08, 0.165, 0.13, 0.14],
        [-1.06, 1.05, 0.155, 0.11, 0.115],
      ],
      8,
      [0, 0.06],
    ),
    '#b3a2a6',
  );
  for (const side of SIDES)
    f.add(place(ellipsoid(0.028, 0.034, 0.02, 5, 3), { at: [side * 0.07, 1.09, -1.115] }), dark);
  eyes(f, [0.195, 1.2, -0.86], 0.05);
  ears(f, [0.33, 1.2, -0.68], [0.15, 0.06, 0.035], 0.25);
  // Swept-back crescents: the outline that says "buffalo" from far away.
  for (const side of SIDES)
    f.add(
      tube(
        [
          vec(side * 0.1, 1.33, -0.72),
          vec(side * 0.33, 1.42, -0.7),
          vec(side * 0.46, 1.56, -0.52),
          vec(side * 0.36, 1.68, -0.3),
        ],
        [0.068, 0.06, 0.042, 0.012],
        { segments: 6, steps: 6, capSteps: 1 },
      ),
      (_x, y) => (y > 1.5 ? '#8f8288' : '#5d525c'),
    );
  return f.finish(0.15);
}

export function goat(): BufferGeometry {
  const f = new Figure();
  fourLegs(f, {
    hipY: 0.5,
    spread: 0.13,
    front: -0.22,
    back: 0.27,
    thick: [0.075, 0.046],
    hoof: '#4b423e',
    hoofM: 0.08,
    sides: 5,
  });
  f.on(JOINT.body);
  f.add(
    trunk(
      [
        [0.36, 0.68, 0.17, 0.17],
        [0.1, 0.66, 0.24, 0.21, 0.23],
        [-0.2, 0.68, 0.22, 0.21, 0.21],
        [-0.36, 0.72, 0.15, 0.16],
      ],
      9,
      [0.08, 0.05],
    ),
    (_x, y) => (y < 0.55 ? SHADED : FULL),
    coat,
  );
  f.on(JOINT.tail, [0, 0.76, 0.4]);
  f.add(
    place(ellipsoid(0.05, 0.11, 0.045, 5, 4), { at: [0, 0.85, 0.44], turn: [0.45, 0, 0] }),
    FULL,
    coat,
  );
  f.on(JOINT.head, [0, 0.74, -0.3]);
  f.add(
    tube([vec(0, 0.68, -0.26), vec(0, 0.88, -0.38), vec(0, 1.04, -0.42)], [0.13, 0.1, 0.09], {
      segments: 7,
      steps: 2,
      capSteps: 1,
    }),
    FULL,
    coat,
  );
  f.add(
    trunk(
      [
        [-0.34, 1.08, 0.12, 0.12],
        [-0.46, 1.08, 0.14, 0.13, 0.12],
        [-0.6, 1.02, 0.09, 0.085, 0.075],
      ],
      8,
      [0.05, 0.05],
    ),
    FULL,
    coat,
  );
  f.add(place(ellipsoid(0.045, 0.032, 0.024, 6, 3), { at: [0, 1.03, -0.655] }), '#e8a79a');
  f.add(
    place(ellipsoid(0.04, 0.1, 0.036, 5, 4), { at: [0, 0.9, -0.56], turn: [0.15, 0, 0] }),
    '#f4ead8',
  );
  eyes(f, [0.125, 1.11, -0.5], 0.036);
  ears(f, [0.2, 1.07, -0.41], [0.1, 0.045, 0.025], 0.3);
  for (const side of SIDES)
    f.add(
      tube(
        [
          vec(side * 0.055, 1.17, -0.44),
          vec(side * 0.085, 1.3, -0.4),
          vec(side * 0.11, 1.36, -0.25),
        ],
        [0.036, 0.03, 0.01],
        { segments: 5, steps: 3, capSteps: 1 },
      ),
      '#8a7358',
    );
  // A brass bell on one outfit: the leader of the flock.
  f.add(place(ellipsoid(0.055, 0.065, 0.055, 6, 4), { at: [0, 0.75, -0.45] }), PAINT.saffron, {
    option: 1,
  });
  return f.finish(0.1);
}

export function pig(): BufferGeometry {
  const f = new Figure();
  const pink = '#f0a8a0';
  fourLegs(f, {
    hipY: 0.24,
    spread: 0.12,
    front: -0.17,
    back: 0.2,
    thick: [0.065, 0.045],
    hoof: pink,
    hoofM: 0.07,
    sides: 5,
  });
  f.on(JOINT.body);
  f.add(
    trunk(
      [
        [0.3, 0.37, 0.15, 0.15],
        [0.1, 0.35, 0.22, 0.2, 0.225],
        [-0.14, 0.36, 0.2, 0.2],
        [-0.26, 0.39, 0.15, 0.16],
      ],
      9,
      [0.06, 0.04],
    ),
    FULL,
    coat,
  );
  f.on(JOINT.tail, [0, 0.44, 0.34]);
  f.add(
    tube(
      [vec(0, 0.44, 0.33), vec(0.03, 0.5, 0.37), vec(-0.02, 0.53, 0.4), vec(0, 0.47, 0.42)],
      0.014,
      { segments: 4, steps: 5, capSteps: 1 },
    ),
    pink,
  );
  f.on(JOINT.head, [0, 0.4, -0.2]);
  f.add(
    trunk(
      [
        [-0.22, 0.41, 0.15, 0.16],
        [-0.34, 0.4, 0.15, 0.14],
        [-0.42, 0.375, 0.085, 0.075],
      ],
      8,
      [0, 0.02],
    ),
    FULL,
    coat,
  );
  f.add(
    trunk(
      [
        [-0.42, 0.37, 0.07, 0.062],
        [-0.485, 0.37, 0.08, 0.07],
      ],
      8,
      [0, 0.012],
    ),
    pink,
  );
  for (const side of SIDES)
    f.add(
      place(ellipsoid(0.014, 0.021, 0.008, 4, 3), { at: [side * 0.028, 0.372, -0.498] }),
      '#7d4a4c',
    );
  eyes(f, [0.105, 0.45, -0.375], 0.03);
  for (const side of SIDES)
    f.add(
      place(ellipsoid(0.065, 0.085, 0.022, 6, 4), {
        at: [side * 0.12, 0.535, -0.3],
        turn: [-0.75, 0, side * -0.55],
      }),
      SHADED,
      coat,
    );
  return f.finish(0.07);
}

export function dog(): BufferGeometry {
  const f = new Figure();
  fourLegs(f, {
    hipY: 0.32,
    spread: 0.09,
    front: -0.14,
    back: 0.17,
    thick: [0.058, 0.036],
    hoof: PAINT.cream,
    hoofM: 0.06,
    sides: 5,
  });
  f.on(JOINT.body);
  f.add(
    trunk(
      [
        [0.24, 0.43, 0.105, 0.11],
        [0.05, 0.42, 0.125, 0.12],
        [-0.14, 0.43, 0.145, 0.14, 0.15],
        [-0.22, 0.47, 0.105, 0.11],
      ],
      8,
      [0.04, 0.04],
    ),
    FULL,
    coat,
  );
  f.add(place(ellipsoid(0.1, 0.11, 0.07, 7, 4), { at: [0, 0.42, -0.2] }), FULL, plume);
  f.on(JOINT.tail, [0, 0.49, 0.25]);
  // Bobtails run in the family of the highland dogs; the others carry theirs over the back.
  f.add(place(ellipsoid(0.042, 0.06, 0.042, 5, 3), { at: [0, 0.53, 0.27] }), FULL, {
    ...coat,
    option: 1,
  });
  f.add(
    tube(
      [vec(0, 0.49, 0.25), vec(0, 0.62, 0.31), vec(0, 0.7, 0.22), vec(0, 0.62, 0.15)],
      [0.04, 0.045, 0.04, 0.02],
      { segments: 6, steps: 5, capSteps: 1 },
    ),
    FULL,
    { ...coat, option: 2 },
  );
  f.on(JOINT.head, [0, 0.5, -0.19]);
  f.add(place(ellipsoid(0.15, 0.137, 0.137, 10, 6), { at: [0, 0.63, -0.24] }), FULL, coat);
  f.add(
    trunk(
      [
        [-0.32, 0.585, 0.08, 0.062],
        [-0.41, 0.58, 0.058, 0.046],
      ],
      7,
      [0, 0.025],
    ),
    FULL,
    plume,
  );
  f.add(place(ellipsoid(0.028, 0.022, 0.02, 6, 3), { at: [0, 0.612, -0.432] }), PAINT.ink);
  eyes(f, [0.07, 0.665, -0.345], 0.027);
  for (const side of SIDES)
    f.add(
      place(ellipsoid(0.05, 0.08, 0.024, 5, 4), {
        at: [side * 0.095, 0.755, -0.215],
        turn: [-0.1, 0, side * -0.28],
      }),
      (_x, y) => (y > 0.76 ? SHADED : FULL),
      coat,
    );
  return f.finish(0.05);
}

export function chicken(): BufferGeometry {
  const f = new Figure();
  const yellow = '#ffa83a';
  const red = '#e8452f';
  for (const side of SIDES) {
    f.on(side < 0 ? JOINT.legA : JOINT.legB, [side * 0.05, 0.14, 0]);
    f.add(place(ellipsoid(0.014, 0.08, 0.014, 4, 2), { at: [side * 0.05, 0.08, 0] }), yellow);
    f.add(place(ellipsoid(0.034, 0.012, 0.05, 5, 2), { at: [side * 0.05, 0.012, -0.02] }), yellow);
  }
  f.on(JOINT.body);
  f.add(
    trunk(
      [
        [0.12, 0.27, 0.055, 0.05],
        [0.02, 0.225, 0.108, 0.1],
        [-0.09, 0.225, 0.08, 0.09],
      ],
      8,
      [0.03, 0.04],
    ),
    FULL,
    coat,
  );
  for (const side of SIDES)
    f.add(
      place(ellipsoid(0.025, 0.06, 0.09, 5, 3), { at: [side * 0.1, 0.235, 0.02] }),
      FULL,
      plume,
    );
  f.on(JOINT.tail, [0, 0.24, 0.11]);
  f.add(
    place(ellipsoid(0.032, 0.09, 0.055, 5, 3), { at: [0, 0.31, 0.15], turn: [0.6, 0, 0] }),
    FULL,
    { ...plume, option: 1 },
  );
  for (const [y, z, lean] of [
    [0.38, 0.135, 0.35],
    [0.33, 0.185, 0.95],
  ] as const)
    f.add(place(ellipsoid(0.028, 0.13, 0.045, 5, 3), { at: [0, y, z], turn: [lean, 0, 0] }), FULL, {
      ...plume,
      option: 2,
    });
  f.on(JOINT.head, [0, 0.25, -0.08]);
  f.add(
    tube([vec(0, 0.24, -0.09), vec(0, 0.39, -0.125)], [0.075, 0.058], {
      segments: 7,
      steps: 1,
      capSteps: 1,
    }),
    FULL,
    coat,
  );
  f.add(place(ellipsoid(0.02, 0.018, 0.045, 5, 3), { at: [0, 0.385, -0.195] }), yellow);
  for (const [y, z, r] of [
    [0.45, -0.15, 0.026],
    [0.463, -0.115, 0.032],
    [0.447, -0.08, 0.024],
  ] as const)
    f.add(place(ellipsoid(0.014, r, r, 4, 2), { at: [0, y, z] }), red);
  f.add(place(ellipsoid(0.014, 0.028, 0.016, 4, 2), { at: [0, 0.34, -0.185] }), red);
  for (const side of SIDES)
    f.add(
      place(ellipsoid(0.008, 0.015, 0.014, 5, 2), { at: [side * 0.055, 0.4, -0.15] }),
      PAINT.ink,
    );
  return f.finish();
}
