import { HAIR_STYLES } from '@phuot/shared';
import type { CharacterLook } from '@phuot/shared';
import {
  BufferGeometry,
  Color,
  Euler,
  Float32BufferAttribute,
  Quaternion,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import { CLOTH_SHADE, PAINT } from '../look/paint';
import {
  backed,
  clamp,
  decal,
  divide,
  domed,
  ellipsoid,
  facing,
  lathe,
  loft,
  mix,
  oval,
  place,
  plate,
  ring,
  roundedBox,
  Sculpt,
  sheet,
  smooth,
  torus,
  tube,
  vec,
  X_AXIS,
  Y_AXIS,
  Z_AXIS,
} from '../look/shapes';
import type { SculptOptions } from '../look/shapes';
import { BONE, SIDES } from './skeleton';

/** Everything here is built round the middle of the skull, looking towards -Z. */

const DEG = Math.PI / 180;
export const HEAD = { a: 0.402, b: 0.386, c: 0.378 } as const;
const chubby = (ny: number) => 1 + 0.055 * Math.exp(-(((ny + 0.34) / 0.34) ** 2));
/** Depth of the front of the face, so that eyes and cheeks lie on the skin. */
export const faceZ = (x: number, y: number): number => {
  const ny = clamp(y / HEAD.b, -0.999, 0.999);
  const nx = x / (HEAD.a * chubby(ny));
  return -HEAD.c * Math.sqrt(Math.max(0.0005, 1 - nx * nx - ny * ny));
};
const onFace = (x: number, y: number, lift: number) => vec(x, y, faceZ(x, y) - lift);

type Edge = (angle: number) => number;
interface Dome {
  a: number;
  b: number;
  c: number;
  /** Lower edge as an angle from the crown; 0 looks forward. */
  edge: Edge;
  middle?: Vector3;
  around?: number;
  rows?: number;
  /** Thickness of the rim; without it only the outer shell is made. */
  rim?: number;
  ripple?: (angle: number, polar: number) => number;
}
/** Shell over the head for helmets, hair and scarves, with a rolled rim and a lining. */
export function dome({
  a,
  b,
  c,
  edge,
  middle = new Vector3(),
  around = 44,
  rows = 12,
  rim = 0,
  ripple,
}: Dome) {
  // The outline of a head is what the eye checks first, so it never gets coarse.
  const count = divide(around, 26);
  const depth = divide(rows, 5);
  const at = (angle: number, polar: number, share = 1) => {
    const r = share * (ripple ? ripple(angle, polar) : 1);
    return vec(
      middle.x + Math.sin(angle) * Math.sin(polar) * a * r,
      middle.y + Math.cos(polar) * b * r,
      middle.z - Math.cos(angle) * Math.sin(polar) * c * r,
    );
  };
  const angles = Array.from({ length: count }, (_, j) => (j / count) * Math.PI * 2 - Math.PI);
  const surface = (points: Vector3[], index: number[], outwards: boolean) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute(
        points.flatMap((p) => [p.x, p.y, p.z]),
        3,
      ),
    );
    return facing(geometry, index, middle, outwards);
  };
  const band = (from: number, bands: number) => {
    const index: number[] = [];
    for (let i = 0; i < bands; i++)
      for (let j = 0; j < count; j++) {
        const p = from + i * count + j;
        const q = from + i * count + ((j + 1) % count);
        index.push(p, q, p + count, q, q + count, p + count);
      }
    return index;
  };
  const points = [at(0, 0)];
  const index: number[] = [];
  for (let i = 1; i <= depth; i++)
    for (const angle of angles) points.push(at(angle, (edge(angle) * i) / depth));
  for (let j = 0; j < count; j++) index.push(0, 1 + ((j + 1) % count), 1 + j);
  const shell = surface(points, [...index, ...band(1, depth - 1)], true);
  if (!rim) return { shell };
  const share = rim / Math.min(a, b, c);
  const turns = divide(4, 2);
  const lip = Array.from({ length: turns + 1 }, (_, i) => (i / turns) * Math.PI).flatMap((u) =>
    angles.map((angle) =>
      at(angle, edge(angle) + Math.sin(u) * rim * 0.9, 1 - share * (1 - Math.cos(u)) * 0.62),
    ),
  );
  const deep = divide(5, 2);
  const inside = Array.from({ length: deep + 1 }, (_, i) =>
    angles.map((angle) => at(angle, edge(angle) * (1 - (i / deep) * 0.5), 1 - share * 1.24)),
  ).flat();
  return {
    shell,
    lip: surface(lip, band(0, turns), true),
    lining: surface(inside, band(0, deep), false),
  };
}
function addDome(sculpt: Sculpt, spec: Dome, shell: string, lip = shell, lining?: string): void {
  const parts = dome(spec);
  sculpt.add(parts.shell, shell);
  if (parts.lip) sculpt.add(parts.lip, lip);
  if (parts.lining && lining) sculpt.add(parts.lining, lining);
}

/** Tapered, slightly flat strand of hair. */
const lock = (
  points: Vector3[],
  radius: readonly number[],
  flatten = 0.55,
  { segments = 8, steps = 9, cap = 0.012 } = {},
) => tube(points, radius, { flatten, segments, steps, cap, capSteps: 2 });

const diamond = (width: number, height = width) =>
  new Shape([
    new Vector2(0, height),
    new Vector2(width, 0),
    new Vector2(0, -height),
    new Vector2(-width, 0),
  ]);

// --- Face -----------------------------------------------------------------------------------

/** Skull, cheeks and both sets of features; expressions switch by shrinking bones. */
export function addFace(
  sculpt: Sculpt,
  female: boolean,
  put: (geometry: BufferGeometry) => BufferGeometry,
): void {
  const skin: SculptOptions = { glow: -1, bone: BONE.head };
  const skull = new SphereGeometry(1, divide(28, 12), divide(20, 9));
  const position = skull.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const k = chubby(y);
    position.setXYZ(i, position.getX(i) * HEAD.a * k, y * HEAD.b, position.getZ(i) * HEAD.c);
  }
  skull.computeVertexNormals();
  sculpt.add(put(skull), PAINT.skin, skin);
  for (const side of SIDES)
    sculpt.add(
      put(decal(side * 0.25, -0.162, oval(0.064, 0.043, 20), faceZ, 0.0035)),
      PAINT.blush,
      skin,
    );
  const [x, y] = [0.152, -0.075];
  const eyes = { bone: BONE.eyes };
  const smile = { bone: BONE.smile };
  for (const side of SIDES) {
    sculpt.add(put(decal(side * x, y, oval(0.054, 0.079), faceZ, 0.005)), PAINT.ink, eyes);
    sculpt.add(
      put(decal(side * x + 0.017, y + 0.027, oval(0.0195, 0.021, 14), faceZ, 0.009, 1)),
      '#FFFFFF',
      eyes,
    );
    sculpt.add(
      put(decal(side * x - 0.017, y - 0.03, oval(0.009, 0.01, 10), faceZ, 0.009, 1)),
      '#C9D2F0',
      eyes,
    );
    if (female)
      for (const [dx, dy] of [
        [0.05, 0.05],
        [0.066, 0.02],
      ] as const) {
        const [px, py] = [side * (x + dx * 0.72), y + dy * 0.9 + 0.012];
        sculpt.add(
          put(
            tube(
              [onFace(px, py, 0.006), onFace(px + side * 0.03, py + 0.02, 0.008)],
              [0.0095, 0.004],
              {
                segments: 6,
                steps: 2,
                cap: 0.003,
              },
            ),
          ),
          PAINT.ink,
          eyes,
        );
      }
    const p = (dx: number, dy: number) => onFace(side * x + dx, y + dy, 0.006);
    sculpt.add(
      put(
        tube(
          [p(-0.06, -0.018), p(-0.034, 0.018), p(0, 0.032), p(0.034, 0.018), p(0.06, -0.018)],
          0.0125,
          {
            segments: 7,
            steps: 12,
          },
        ),
      ),
      PAINT.ink,
      smile,
    );
  }
  const m = (dx: number, dy: number) => onFace(dx, dy, 0.005);
  sculpt.add(
    put(
      tube(
        [m(-0.062, -0.196), m(-0.034, -0.219), m(0, -0.227), m(0.034, -0.219), m(0.062, -0.196)],
        0.0105,
        { segments: 7, steps: 14 },
      ),
    ),
    PAINT.ink,
    { bone: BONE.calm },
  );
  const laugh = Array.from({ length: 13 }, (_, i): [number, number] => {
    const t = Math.PI + (i / 12) * Math.PI;
    return [Math.cos(t) * 0.082, Math.sin(t) * 0.09 + 0.03];
  });
  laugh.push([0.04, 0.033], [0, 0.034], [-0.04, 0.033]);
  sculpt.add(put(decal(0, -0.215, laugh, faceZ, 0.005)), '#8A2C3C', smile);
  sculpt.add(put(decal(0, -0.253, oval(0.042, 0.02, 14), faceZ, 0.008, 2)), '#FF8E8E', smile);
}

export function addEars(sculpt: Sculpt): void {
  for (const side of SIDES) {
    sculpt.add(
      place(ellipsoid(0.052, 0.082, 0.06, 14, 10), { at: [side * 0.404, -0.055, 0.02] }),
      PAINT.skin,
      {
        glow: -1,
      },
    );
    sculpt.add(
      place(ellipsoid(0.02, 0.05, 0.034, 10, 8), { at: [side * 0.444, -0.055, 0.004] }),
      '#F5B79A',
      { glow: -1 },
    );
  }
}
export function addBrows(sculpt: Sculpt, female: boolean, paint: string = PAINT.hair): void {
  for (const side of SIDES) {
    const p = (dx: number, dy: number) => onFace(side * dx, dy, 0.004);
    sculpt.add(
      tube(
        [p(0.095, 0.052), p(0.15, female ? 0.074 : 0.07), p(0.208, 0.048)],
        female ? [0.006, 0.0095, 0.004] : [0.009, 0.0135, 0.006],
        { segments: 6, steps: 8 },
      ),
      paint,
    );
  }
}

// --- Helmet ---------------------------------------------------------------------------------

/** The shell sits a little above and behind the skull. */
const SHELL = { a: 0.488, b: 0.486, c: 0.496, middle: vec(0, 0.032, 0.022) } as const;

export function addHelmet(sculpt: Sculpt, look: CharacterLook, main: string): void {
  const { middle } = SHELL;
  const half = look.helmetId === 'half';
  const adventure = look.helmetId === 'adventure';
  const edge: Edge = half
    ? (angle) => (86 + 10 * smooth(60, 150, Math.abs(angle) / DEG)) * DEG
    : (angle) => mix(79, 137, smooth(58, 92, Math.abs(angle) / DEG)) * DEG;
  addDome(
    sculpt,
    { ...SHELL, edge, rim: 0.05, around: 52 },
    main,
    half ? PAINT.ink : CLOTH_SHADE[look.helmetColor],
    '#4A3A4C',
  );
  // Painted stripe from the brow over the crown to the nape: riders are mostly seen from behind.
  const [front, back] = half ? [84, -94] : [74, -134];
  const steps = divide(26, 16);
  const stripe = Array.from({ length: steps + 1 }, (_, i) => {
    const t = mix(front, back, i / steps) * DEG;
    const width = 0.092 + 0.016 * Math.sin((i / steps) * Math.PI);
    return Array.from({ length: 7 }, (_, j) => {
      const x = mix(-width, width, j / 6);
      const s = Math.sqrt(Math.max(0, 1 - (x / SHELL.a) ** 2));
      return vec(
        middle.x + x * 1.004,
        middle.y + Math.cos(t) * (SHELL.b + 0.007) * s,
        middle.z - Math.sin(t) * (SHELL.c + 0.007) * s,
      );
    });
  });
  sculpt.add(sheet(stripe, middle), PAINT.cream);
  // Peak.
  const reach = adventure ? 0.3 : 0.075;
  const spread = half ? 60 : 76;
  const [y0, arch] = half ? [0.03, 0.05] : [0.075, 0.078];
  const slope = adventure ? 0.12 : -0.62;
  const peakSteps = divide(30, 12);
  const peak = Array.from({ length: peakSteps + 1 }, (_, i) => {
    const u = (i / peakSteps) * 2 - 1;
    const angle = u * spread * DEG;
    const e = Math.max(0, Math.cos((u * Math.PI) / 2)) ** 0.62;
    const y = y0 + arch * e;
    const s = Math.sqrt(1 - (y / SHELL.b) ** 2);
    const out = vec(Math.sin(angle), 0, -Math.cos(angle));
    const center = vec(
      middle.x + Math.sin(angle) * SHELL.a * s,
      middle.y + y,
      middle.z - Math.cos(angle) * SHELL.c * s,
    ).addScaledVector(out, (reach * e) / 2);
    const along = out
      .clone()
      .multiplyScalar(Math.cos(slope))
      .add(vec(0, Math.sin(slope), 0));
    const across = out
      .clone()
      .multiplyScalar(-Math.sin(slope))
      .add(vec(0, Math.cos(slope), 0));
    return ring(center, along, across, 0.044 + (reach * e) / 2, 0.02 + 0.058 * e, {
      power: 2.3,
      segments: 14,
      below: 0.016 + 0.028 * e,
    });
  });
  sculpt.add(loft(domed(peak, 0.012, 0.012, 2)), PAINT.ink);
  if (half) {
    for (const side of SIDES)
      sculpt.add(
        tube(
          [
            vec(side * 0.45, -0.02, 0),
            vec(side * 0.425, -0.16, -0.05),
            vec(side * 0.31, -0.33, -0.1),
            vec(side * 0.1, -0.405, -0.13),
          ],
          0.014,
          { segments: 6, steps: 10 },
        ),
        PAINT.ink,
      );
    return;
  }
  for (const side of SIDES) {
    const turn = [0, 0, -side * 1.42] as const;
    sculpt.add(
      place(
        lathe(
          [
            [0, 0.062],
            [0.016, 0.06],
          ],
          { end: 0.01, segments: 18, steps: 1 },
        ),
        { at: [side * 0.476, 0.1, -0.075], turn },
      ),
      PAINT.ink,
    );
    sculpt.add(
      place(
        lathe(
          [
            [0, 0.03],
            [0.012, 0.028],
          ],
          { end: 0.006, segments: 12, steps: 1 },
        ),
        { at: [side * 0.494, 0.103, -0.075], turn },
      ),
      PAINT.saffron,
    );
  }
  for (const [size, paint, lift] of [
    [0.062, PAINT.saffron, 0.006],
    [0.036, PAINT.pink, 0.012],
  ] as const) {
    const t = -80 * DEG;
    sculpt.add(
      place(plate(diamond(size), 0.014, 0.003), {
        at: [
          0,
          middle.y + Math.cos(t) * (SHELL.b + lift),
          middle.z - Math.sin(t) * (SHELL.c + lift),
        ],
        turn: [-0.17, 0, 0],
      }),
      paint,
    );
  }
  if (!adventure) return;
  const guardSteps = divide(24, 10);
  const guard = Array.from({ length: guardSteps + 1 }, (_, i) => {
    const u = (i / guardSteps) * 2 - 1;
    const angle = u * 96 * DEG;
    const e = Math.cos((u * Math.PI) / 2);
    return ring(
      vec(
        Math.sin(angle) * 0.47,
        -0.262 - 0.052 * e,
        middle.z - Math.cos(angle) * (0.47 + 0.055 * e),
      ),
      vec(Math.sin(angle), 0, -Math.cos(angle)),
      Y_AXIS,
      0.03 + 0.012 * e,
      0.072 - 0.014 * e,
      { power: 2.6, segments: 12 },
    );
  });
  sculpt.add(loft(domed(guard, 0.01, 0.01, 2)), main);
  for (const side of SIDES)
    sculpt.add(
      place(roundedBox(0.03, 0.044, 0.02, 0.008, 1), {
        at: [side * 0.075, -0.315, middle.z - 0.565],
        turn: [0, -side * 0.14, 0],
      }),
      PAINT.ink,
    );
}

// --- Hair -----------------------------------------------------------------------------------

const SCALP = { a: 0.425, b: 0.42, c: 0.412 } as const;
type HairId = CharacterLook['hairId'];

function hairline(hair: HairId): Edge {
  const bob = hair === 'bob' || hair === 'long';
  const female = bob || hair === 'ponytail' || hair === 'twin-buns';
  const brow = female ? 60 : 57;
  const ear = bob ? 131 : female ? 104 : 98;
  const nape = bob ? 134 : female ? 126 : 122;
  const [from, to] = bob ? [50, 68] : [44, 84];
  return (angle) => {
    const d = Math.abs(angle) / DEG;
    return (
      (d < 92 ? mix(brow, ear, smooth(from, to, d)) : mix(ear, nape, smooth(92, 140, d))) * DEG
    );
  };
}

const { hair: HAIR, hairLight: HAIR_LIGHT } = PAINT;

function addFringe(sculpt: Sculpt, tucked: boolean): void {
  const y0 = tucked ? 0.17 : 0.31;
  const [h0, h1, h2] = tucked ? [0.03, -0.004, -0.012] : [-0.03, -0.038, -0.018];
  const drop = tucked ? 0.035 : 0;
  const at = (x: number, y: number, lift: number) =>
    vec(x, y, faceZ(clamp(x, -0.39, 0.39), y) + lift);
  for (const [from, to, end, width, paint] of [
    [-0.2, -0.335, -0.01, 0.092, HAIR],
    [0.24, 0.335, 0, 0.092, HAIR],
    [-0.1, -0.215, 0.062, 0.108, HAIR],
    [0.15, 0.225, 0.07, 0.104, HAIR],
    [-0.03, -0.085, 0.082, 0.106, HAIR_LIGHT],
    [0.06, 0.07, 0.092, 0.104, HAIR],
  ] as const) {
    const x0 = tucked ? mix(from, to, 0.55) : from;
    const y1 = end - drop;
    const [xm, ym] = [(x0 + to) / 2, (y0 + y1) / 2 + (tucked ? 0 : 0.035)];
    sculpt.add(
      lock(
        [at(x0, y0, h0), at(xm, ym, h1), at(to, y1, h2)],
        [width * 0.85, width * 1.06, width * 0.46],
        tucked ? 0.22 : 0.36,
        { segments: 10, steps: 10 },
      ),
      paint,
    );
  }
}
function addTail(sculpt: Sculpt, top: Vector3, length: number, r: number, aside: number): void {
  const down = (x: number, y: number, z: number) => top.clone().add(vec(x, y, z));
  sculpt.add(
    lock(
      [
        top,
        down(aside * 0.35, -length * 0.22, 0.1),
        down(aside * 0.8, -length * 0.62, 0.115),
        down(aside, -length, 0.05),
      ],
      [r * 0.62, r, r * 0.92, r * 0.2],
      0.86,
      { segments: 12, steps: 14 },
    ),
    HAIR,
  );
  sculpt.add(
    place(torus(r * 0.52, 0.026, 8, 16), {
      at: down(aside * 0.05, -0.012, 0.02),
      turn: [0.95, 0, 0],
    }),
    PAINT.pink,
  );
}
const addSidelock = (sculpt: Sculpt, side: number, y0: number, y1: number, r: number) =>
  sculpt.add(
    lock(
      [
        vec(side * 0.375, y0, -0.12),
        vec(side * 0.415, (y0 + y1) / 2, -0.135),
        vec(side * 0.365, y1, -0.16),
      ],
      [r * 0.8, r, r * 0.3],
      0.6,
      { segments: 9 },
    ),
    HAIR,
  );

/** One bun of the right-hand side; the left one is its mirror image. */
export function addBun(sculpt: Sculpt, side: number, tucked: boolean, closed: boolean): void {
  const at = closed
    ? vec(side * 0.25, -0.415, 0.27)
    : tucked
      ? vec(side * 0.32, -0.32, 0.26)
      : vec(side * 0.27, 0.37, 0.06);
  const r = closed ? 0.118 : 0.142;
  sculpt.add(place(ellipsoid(r, r * 0.95, r, 16, 12), { at }), HAIR);
  sculpt.add(
    place(torus(r * 0.69, 0.028, 8, 18), {
      at: at.clone().multiplyScalar(0.82),
      spin: new Quaternion().setFromUnitVectors(Z_AXIS, at.clone().normalize()),
    }),
    PAINT.saffron,
  );
}

/** Hair without its buns. Under a helmet only what really shows is built. */
export function addHair(sculpt: Sculpt, look: CharacterLook, tucked: boolean): void {
  const hair = look.hairId;
  /** A closed helmet hides the nape. */
  const closed = tucked && look.helmetId !== 'half';
  const puff = closed ? 0 : hair === 'bob' ? 0.2 : hair === 'long' ? 0.13 : 0;
  const shrink = tucked ? 0.985 : hair === 'crew' ? 0.965 : 1;
  addDome(
    sculpt,
    {
      a: SCALP.a * shrink,
      b: SCALP.b * shrink,
      c: SCALP.c * shrink,
      middle: vec(0, 0.012, 0.008),
      edge: hairline(hair),
      rim: 0.03,
      rows: 10,
      ripple: (angle, polar) =>
        1 +
        0.011 * Math.sin(angle * 11) * smooth(0.25, 1.1, polar) +
        (hair === 'crew' || tucked ? 0 : 0.02 * Math.sin(polar * 2)) +
        puff * smooth(78 * DEG, 122 * DEG, polar),
    },
    HAIR,
  );
  switch (hair) {
    case 'crew': {
      if (tucked) break;
      addDome(
        sculpt,
        {
          a: 0.372,
          b: 0.442,
          c: 0.378,
          middle: vec(0, 0.022, -0.012),
          edge: (angle) => (58 + 3.5 * Math.cos(angle * 2) + 1.6 * Math.sin(angle * 13)) * DEG,
          rim: 0.035,
          around: 52,
          rows: 9,
          ripple: (angle, polar) => 1 + 0.014 * Math.sin(angle * 13) * smooth(0.45, 1, polar),
        },
        HAIR_LIGHT,
        HAIR,
      );
      for (const [x, x2, y2, w] of [
        [0.1, -0.06, 0.45, 0.088],
        [0.02, -0.17, 0.4, 0.078],
        [0.17, 0.09, 0.44, 0.07],
      ] as const)
        sculpt.add(
          lock(
            [
              vec(x, 0.27, faceZ(x, 0.27) + 0.012),
              vec(mix(x, x2, 0.45), 0.385, -0.31),
              vec(x2, y2, -0.315),
            ],
            [w * 0.8, w, w * 0.16],
            0.62,
            { segments: 9 },
          ),
          HAIR_LIGHT,
        );
      break;
    }
    case 'side-part':
      if (tucked) break;
      for (const [x0, x1, y1, w, paint] of [
        [0.13, -0.05, 0.2, 0.1, HAIR],
        [0.1, -0.2, 0.155, 0.105, HAIR_LIGHT],
        [0.06, -0.33, 0.1, 0.1, HAIR],
        [0.17, 0.3, 0.17, 0.082, HAIR],
      ] as const)
        sculpt.add(
          lock(
            [
              vec(x0, 0.4, -0.06),
              vec((x0 + x1) / 2, 0.375, -0.28),
              vec(x1, y1, faceZ(x1, y1) - 0.03),
            ],
            [w * 0.8, w, w * 0.3],
            0.5,
            { steps: 10 },
          ),
          paint,
        );
      break;
    case 'spiky':
      if (tucked) break;
      for (const [x, z, h, light] of [
        [0, -0.23, 0.2, false],
        [-0.15, -0.2, 0.18, true],
        [0.15, -0.2, 0.18, true],
        [-0.27, -0.08, 0.15, false],
        [0.27, -0.08, 0.15, false],
        [0, -0.03, 0.21, true],
        [-0.15, 0.06, 0.18, false],
        [0.15, 0.06, 0.18, false],
        [0, 0.19, 0.16, false],
        [-0.24, 0.16, 0.13, true],
        [0.24, 0.16, 0.13, true],
      ] as const) {
        const y = SCALP.b * Math.sqrt(Math.max(0.04, 1 - (x / SCALP.a) ** 2 - (z / SCALP.c) ** 2));
        const root = vec(x, y - 0.03, z);
        const out = vec(x * 0.9, y + 0.1, z * 0.7 - 0.05).normalize();
        sculpt.add(
          lock(
            [
              root,
              root.clone().addScaledVector(out, h * 0.55),
              root
                .clone()
                .addScaledVector(out, h)
                .add(vec(0, 0, -0.045)),
            ],
            [0.092, 0.07, 0.012],
            0.85,
            { steps: 6, cap: 0.006 },
          ),
          light ? HAIR_LIGHT : HAIR,
        );
      }
      break;
    case 'curly':
      if (tucked) {
        for (const x of [-0.12, 0, 0.12])
          sculpt.add(place(ellipsoid(0.07, 0.05, 0.05, 10, 8), { at: [x, 0.135, -0.36] }), HAIR);
        break;
      }
      for (let i = 0; i < 26; i++) {
        const polar = Math.acos(1 - ((i + 0.5) / 26) * 1.02);
        const angle = i * 2.39996;
        const front = Math.cos(angle) * Math.sin(polar);
        // Leaves the face free.
        if ((polar > 62 * DEG && front > 0.5) || (polar > 80 * DEG && front > -0.35)) continue;
        sculpt.add(
          place(ellipsoid(0.105, 0.1, 0.105, 10, 8), {
            at: [
              Math.sin(angle) * Math.sin(polar) * 0.4,
              0.03 + Math.cos(polar) * 0.4,
              -front * 0.385,
            ],
          }),
          i % 3 ? HAIR : HAIR_LIGHT,
        );
      }
      break;
    case 'bob':
      addFringe(sculpt, tucked);
      if (closed) {
        const steps = divide(26, 10);
        const hem = Array.from({ length: steps + 1 }, (_, i) => {
          const u = (i / steps) * 2 - 1;
          const angle = u * 112 * DEG;
          const e = Math.sqrt(Math.max(0, Math.cos((u * Math.PI) / 2)));
          const [s, c] = [Math.sin(angle), Math.cos(angle)];
          return ring(
            vec(s * 0.335, -0.33 - 0.012 * e, c * 0.335 + 0.015),
            vec(s, -0.42, c).normalize(),
            vec(-s * 0.42, 1, -c * 0.42).normalize(),
            0.016 + 0.024 * e,
            0.03 + 0.078 * e,
            { power: 2.6, segments: 12 },
          );
        });
        sculpt.add(loft(domed(hem, 0.01, 0.01, 2)), HAIR);
      }
      if (!tucked)
        sculpt.add(
          place(roundedBox(0.085, 0.036, 0.03, 0.012, 2), {
            at: [0.27, 0.21, faceZ(0.27, 0.21) - 0.085],
            turn: [0, -0.6, -0.5],
          }),
          PAINT.saffron,
        );
      break;
    case 'ponytail':
      addFringe(sculpt, tucked);
      if (!closed)
        for (const side of SIDES) addSidelock(sculpt, side, tucked ? -0.02 : 0.1, -0.2, 0.062);
      if (tucked) addTail(sculpt, vec(0, -0.27, 0.43), 0.5, 0.135, -0.1);
      else addTail(sculpt, vec(0, 0.17, 0.42), 0.72, 0.155, -0.1);
      break;
    case 'long': {
      addFringe(sculpt, tucked);
      for (const side of SIDES)
        sculpt.add(
          lock(
            [
              closed ? vec(side * 0.3, -0.24, -0.02) : vec(side * 0.37, -0.05, -0.05),
              closed ? vec(side * 0.345, -0.37, -0.09) : vec(side * 0.375, -0.3, -0.12),
              vec(side * 0.33, -0.52, -0.215),
              vec(side * 0.3, -0.72, -0.235),
            ],
            [0.07, 0.085, 0.075, 0.018],
            0.62,
            { segments: 9, steps: 12 },
          ),
          HAIR,
        );
      const top = tucked ? -0.24 : -0.02;
      const steps = divide(12, 6);
      const fall = Array.from({ length: steps + 1 }, (_, i) => {
        const u = i / steps;
        return ring(
          vec(0, top - u * (tucked ? 0.5 : 0.72), 0.2 + 0.1 * Math.sin(u * 2.2)),
          X_AXIS,
          Z_AXIS,
          (tucked ? 0.34 : 0.4) * (1 - 0.3 * u ** 2.4),
          0.13 * (1 - 0.45 * u ** 2),
          { power: 2.4, segments: 20 },
        );
      });
      sculpt.add(loft(domed(fall, 0.03, 0.05, 3)), HAIR);
      break;
    }
    case 'twin-buns':
      addFringe(sculpt, tucked);
      if (!closed)
        for (const side of SIDES) addSidelock(sculpt, side, tucked ? -0.02 : 0.1, -0.22, 0.06);
      break;
  }
}

export function assertHair(look: CharacterLook): void {
  if (!HAIR_STYLES[look.gender].some((id) => id === look.hairId))
    throw new RangeError('Hair style must match gender');
}

// --- People of the road -----------------------------------------------------------------------

export type Headwear = 'beret' | 'headscarf' | 'cap' | 'straw-hat';
const SILVER = '#E9E4DA';

/** Short silver hair, bushy brows, moustache and beard of a grandfather. */
function addGrandfather(sculpt: Sculpt): void {
  const silver = SILVER;
  addDome(
    sculpt,
    {
      a: SCALP.a * 0.97,
      b: SCALP.b * 0.97,
      c: SCALP.c * 0.97,
      middle: vec(0, 0.01, 0.01),
      edge: (angle) => {
        const d = Math.abs(angle) / DEG;
        return (d < 95 ? mix(52, 100, smooth(56, 88, d)) : mix(100, 120, smooth(95, 140, d))) * DEG;
      },
      rim: 0.03,
      around: 40,
      rows: 8,
    },
    silver,
  );
  for (const side of SIDES) {
    const p = (dx: number, dy: number, lift = 0.006) => onFace(side * dx, dy, lift);
    sculpt.add(
      tube([p(0.085, 0.052), p(0.15, 0.078), p(0.218, 0.05)], [0.014, 0.021, 0.01], {
        segments: 7,
        steps: 8,
      }),
      silver,
    );
    sculpt.add(
      tube(
        [p(0.004, -0.163, 0.02), p(0.055, -0.172, 0.022), p(0.118, -0.205, 0.012)],
        [0.024, 0.027, 0.008],
        { segments: 8, steps: 8 },
      ),
      silver,
    );
  }
  sculpt.add(
    lock(
      [vec(0, -0.33, -0.26), vec(0, -0.4, -0.28), vec(0, -0.5, -0.25)],
      [0.07, 0.066, 0.012],
      0.7,
      {
        segments: 9,
      },
    ),
    silver,
  );
  addWrinkles(sculpt);
}

/** Laughter lines beside the eyes. */
function addWrinkles(sculpt: Sculpt): void {
  for (const side of SIDES) {
    const p = (dx: number, dy: number) => onFace(side * dx, dy, 0.003);
    for (const [from, to] of [
      [p(0.232, -0.045), p(0.262, -0.03)],
      [p(0.236, -0.07), p(0.268, -0.075)],
    ] as const)
      sculpt.add(tube([from, to], 0.0055, { segments: 5, steps: 3 }), '#D9A58A');
  }
}

function addBeret(sculpt: Sculpt, paint: string): void {
  const spin = new Quaternion().setFromEuler(new Euler(-0.08, 0, -0.12));
  const at = vec(0, 0.24, 0.005);
  sculpt.add(
    place(
      lathe(
        [
          [0, 0.4],
          [0.03, 0.418],
          [0.075, 0.47],
          [0.13, 0.482],
          [0.185, 0.41],
          [0.215, 0.24],
          [0.222, 0.06],
        ],
        { segments: 30, steps: 3, end: 0.004 },
      ),
      { at, spin },
    ),
    paint,
  );
  sculpt.add(
    place(
      lathe(
        [
          [-0.012, 0.402],
          [0.045, 0.416],
        ],
        { segments: 30, steps: 1 },
      ),
      { at, spin },
    ),
    PAINT.indigo,
  );
  sculpt.add(
    place(ellipsoid(0.03, 0.035, 0.03, 10, 8), {
      at: vec(0, 0.235, 0).applyQuaternion(spin).add(at),
    }),
    PAINT.indigo,
  );
}

/** Peaked cap of postmen and photographers. */
function addCap(sculpt: Sculpt, paint: string): void {
  addDome(
    sculpt,
    {
      a: 0.452,
      b: 0.4,
      c: 0.45,
      middle: vec(0, 0.06, 0.012),
      edge: (angle) => (77 + 8 * smooth(60, 150, Math.abs(angle) / DEG)) * DEG,
      rim: 0.03,
      around: 44,
    },
    paint,
    PAINT.ink,
  );
  const rows = Array.from({ length: 4 }, (_, i) => {
    const out = i / 3;
    return Array.from({ length: 13 }, (_unused, j) => {
      const angle = ((j / 12) * 2 - 1) * 1.02;
      const reach = 0.44 + 0.2 * out * Math.cos(angle * 1.35);
      return vec(
        Math.sin(angle) * reach,
        0.15 + 0.055 * Math.cos(angle * 1.5) - 0.085 * out,
        0.012 - Math.cos(angle) * reach,
      );
    });
  });
  sculpt.add(backed(sheet(rows, vec(0, -1, -0.4))), PAINT.ink);
  sculpt.add(
    place(ellipsoid(0.036, 0.022, 0.036, 10, 6), { at: [0, 0.462, 0.012] }),
    PAINT.saffron,
  );
}

/** Conical leaf hat with a ribbon under the chin. */
function addStrawHat(sculpt: Sculpt, ribbon: string): void {
  sculpt.add(
    lathe(
      [
        [0.105, 0.6],
        [0.122, 0.622],
        [0.15, 0.6],
        [0.36, 0.33],
        [0.56, 0.05],
        [0.585, 0.012],
      ],
      { segments: 36, steps: 2 },
    ),
    '#F6D98F',
  );
  for (const [y, r] of [
    [0.205, 0.533],
    [0.33, 0.372],
    [0.45, 0.21],
  ] as const)
    sculpt.add(
      place(torus(r, 0.009, 5, 32), { at: [0, y, 0], turn: [Math.PI / 2, 0, 0] }),
      '#DDB768',
    );
  for (const side of SIDES)
    sculpt.add(
      tube(
        [
          vec(side * 0.4, 0.12, -0.03),
          vec(side * 0.385, -0.16, -0.06),
          vec(side * 0.05, -0.41, -0.17),
        ],
        0.016,
        { segments: 6, steps: 10 },
      ),
      ribbon,
    );
}

function addHeadscarf(sculpt: Sculpt, cloth: string, older: boolean): void {
  const edgePaint = '#FFD98A';
  addBrows(sculpt, true, older ? SILVER : HAIR);
  for (const [x0, x1, y0, y1, w] of [
    [-0.02, -0.27, 0.262, 0.075, 0.075],
    [0.03, 0.25, 0.262, 0.1, 0.066],
  ] as const) {
    const [xm, ym] = [(x0 + x1) / 2, (y0 + y1) / 2 + 0.03];
    sculpt.add(
      lock(
        [
          vec(x0, y0, faceZ(x0, y0) + 0.004),
          onFace(xm, ym, 0.006),
          vec(x1, y1, faceZ(x1, y1) + 0.002),
        ],
        [w * 0.8, w, w * 0.4],
        0.34,
      ),
      older ? SILVER : HAIR,
    );
  }
  addDome(
    sculpt,
    {
      a: 0.446,
      b: 0.44,
      c: 0.435,
      middle: vec(0, 0.012, 0.012),
      edge: (angle) => {
        const d = Math.abs(angle) / DEG;
        return (d < 95 ? mix(49, 138, smooth(38, 88, d)) : 140) * DEG;
      },
      rim: 0.035,
      around: 48,
      ripple: (angle, polar) => 1 + 0.008 * Math.sin(angle * 9) * smooth(0.6, 1.6, polar),
    },
    cloth,
    edgePaint,
    `#${new Color(cloth).multiplyScalar(0.5).getHexString()}`,
  );
  for (const side of SIDES)
    sculpt.add(
      lock(
        [
          vec(side * 0.02, -0.37, -0.27),
          vec(side * 0.09, -0.41, -0.32),
          vec(side * 0.13, -0.5, -0.3),
        ],
        [0.035, 0.05, 0.02],
        0.5,
      ),
      cloth,
    );
  sculpt.add(place(ellipsoid(0.045, 0.04, 0.04, 10, 8), { at: [0, -0.375, -0.29] }), edgePaint);
}

/** Everyday headwear for the people met on the way; it imitates no particular community. */
export function addHeadwear(
  sculpt: Sculpt,
  kind: Headwear,
  paint: string | undefined,
  { older = false, female = false }: { older?: boolean; female?: boolean } = {},
): void {
  if (older && !female) addGrandfather(sculpt);
  else if (older) addWrinkles(sculpt);
  if (kind === 'beret') addBeret(sculpt, paint ?? '#2E3D6B');
  else if (kind === 'cap') addCap(sculpt, paint ?? '#34406E');
  else if (kind === 'straw-hat') addStrawHat(sculpt, paint ?? '#E4573D');
  else addHeadscarf(sculpt, paint ?? '#E4573D', older);
}

/** Round glasses resting on the ears. */
export function addGlasses(sculpt: Sculpt): void {
  const [x, y, r] = [0.155, -0.075, 0.1] as const;
  for (const side of SIDES) {
    const rim = Array.from({ length: 14 }, (_, i) => {
      const angle = (i / 14) * Math.PI * 2;
      const [px, py] = [side * x + Math.cos(angle) * r, y + Math.sin(angle) * r];
      return vec(px, py, faceZ(side * x * 0.9, y) - 0.03 + 0.055 * Math.max(0, side * px - x));
    });
    sculpt.add(tube(rim, 0.0125, { closed: true, segments: 6, steps: 26 }), PAINT.ink);
    sculpt.add(
      tube(
        [
          vec(side * (x + r), y + 0.01, faceZ(side * x * 0.9, y) - 0.022),
          vec(side * 0.36, y + 0.02, -0.17),
          vec(side * 0.415, y + 0.02, 0.0),
        ],
        0.011,
        { segments: 5, steps: 6 },
      ),
      PAINT.ink,
    );
  }
  const bridge = faceZ(0, y) - 0.028;
  sculpt.add(
    tube(
      [
        vec(-x + r, y + 0.015, bridge),
        vec(0, y + 0.03, bridge - 0.008),
        vec(x - r, y + 0.015, bridge),
      ],
      0.011,
      {
        segments: 5,
        steps: 5,
      },
    ),
    PAINT.ink,
  );
}
