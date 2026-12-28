import { BufferGeometry, Color, Float32BufferAttribute, Shape, Vector2, Vector3 } from 'three';
import { PAINT } from '../look/paint';
import {
  between,
  domed,
  ellipsoid,
  backed,
  lathe,
  loft,
  mix,
  place,
  plate,
  ring,
  roundedBox,
  Sculpt,
  smooth,
  smoothStations,
  torus,
  tube,
  vec,
  X_AXIS,
  Y_AXIS,
  Z_AXIS,
} from '../look/shapes';
import type { BoneWeights, LatheStation } from '../look/shapes';
import { armOf, BONE, HEIGHT, HIP_M, SHOULDER_M, SIDES, thighOf } from './skeleton';

export type Cloth = readonly [main: string, shade: string];

/** Coat front as [height, depth], so that zips and buttons lie on the cloth. */
const FRONT = [
  [0.9, 0.185],
  [0.95, 0.232],
  [1.08, 0.248],
  [1.28, 0.248],
  [1.45, 0.226],
  [1.57, 0.182],
  [1.66, 0.13],
] as const;
const onCoat = (x: number, y: number): Vector3 => {
  let depth = 0.12;
  for (let i = 0; i < FRONT.length - 1; i++) {
    const [y0, z0] = FRONT[i]!;
    const [y1, z1] = FRONT[i + 1]!;
    if (y <= y1) {
      depth = mix(z0, z1, smooth(y0, y1, y));
      break;
    }
  }
  return vec(x, y, -depth * Math.sqrt(1 - (x / 0.3) ** 2) - 0.004);
};
const split = (upper: number, height: number, blend: number) => {
  return (_x: number, y: number): BoneWeights => {
    const w = smooth(height - blend, height + blend, y);
    return [
      [upper, w],
      [upper + 1, 1 - w],
    ];
  };
};

/** Coat with sleeves. */
export function addShirt(sculpt: Sculpt, [main, shade]: Cloth, female: boolean): void {
  const waist = female ? 0.93 : 1;
  sculpt.onBone(BONE.chest);
  sculpt.add(
    lathe(
      [
        [0.85, 0.23, 0.19],
        [0.93, 0.29, 0.236],
        [1.08, 0.3 * waist, 0.248],
        [1.28, 0.298 * waist, 0.248],
        [1.45, 0.276 * waist, 0.226],
        [1.57, 0.22 * waist, 0.182],
        [1.66, 0.14, 0.13],
        [1.72, 0.108, 0.108],
      ],
      { segments: 28, steps: 3 },
    ),
    main,
  );
  sculpt.add(
    lathe(
      [
        [0.86, 0.264, 0.216],
        [0.885, 0.3, 0.246],
        [0.935, 0.307, 0.253],
        [0.96, 0.299, 0.247],
      ],
      { segments: 28, steps: 2 },
    ),
    shade,
  );
  for (const side of SIDES)
    sculpt.add(
      tube([onCoat(side * 0.115, 1.175), onCoat(side * 0.17, 1.12)], 0.011, {
        segments: 6,
        steps: 4,
      }),
      shade,
    );
  for (const [i, side] of SIDES.entries()) {
    const x = side * SHOULDER_M;
    const upper = armOf(i);
    const stations = smoothStations(
      [
        [1.545, 0.112],
        [1.46, 0.116],
        [1.36, 0.108],
        [1.3, 0.102],
        [1.265, 0.1],
        [1.22, 0.098],
        [1.12, 0.093],
        [1.05, 0.09],
      ].map(([y, r]) => ({ y: y!, r: r! })),
      2,
    );
    sculpt.add(
      loft(
        domed(
          stations.map(({ y, r }) => ring(vec(x, y, 0), X_AXIS, Z_AXIS, r, r, { segments: 16 })),
          0.085,
          0.01,
          3,
        ),
      ),
      main,
      { weights: split(upper, HEIGHT.elbow, 0.08) },
    );
    sculpt.add(
      place(
        lathe(
          [
            [1.02, 0.088],
            [1.03, 0.098],
            [1.075, 0.1],
            [1.09, 0.092],
          ],
          { segments: 16, steps: 2 },
        ),
        { at: [x, 0, 0] },
      ),
      shade,
      { bone: upper + 1 },
    );
  }
}

export function addTrousers(sculpt: Sculpt, main: string): void {
  sculpt.onBone(BONE.hips);
  sculpt.add(
    lathe(
      [
        [0.79, 0.11, 0.1],
        [0.84, 0.215, 0.18],
        [0.94, 0.262, 0.214],
        [1.03, 0.24, 0.2],
      ],
      { segments: 22, steps: 3, start: 0.02 },
    ),
    main,
  );
  const hem = `#${new Color(main).lerp(new Color('#FFFFFF'), 0.3).getHexString()}`;
  for (const [i, side] of SIDES.entries()) {
    const x = side * HIP_M;
    const thigh = thighOf(i);
    const stations = smoothStations(
      [
        [0.98, 0.142],
        [0.86, 0.146],
        [0.72, 0.134],
        [0.64, 0.127],
        [0.58, 0.125],
        [0.52, 0.122],
        [0.42, 0.117],
        [0.3, 0.116],
        [0.24, 0.116],
      ].map(([y, r]) => ({ y: y!, r: r! })),
      2,
    );
    sculpt.add(
      loft(
        domed(
          stations.map(({ y, r }) =>
            ring(vec(x, y, 0), X_AXIS, Z_AXIS, r, r * 1.02, { segments: 18 }),
          ),
          0.1,
          0.02,
          3,
        ),
      ),
      main,
      { weights: split(thigh, HEIGHT.knee, 0.1) },
    );
    sculpt.add(
      place(
        lathe(
          [
            [0.235, 0.122],
            [0.25, 0.132],
            [0.3, 0.133],
            [0.318, 0.124],
          ],
          { segments: 18, steps: 2 },
        ),
        { at: [x, 0, 0] },
      ),
      hem,
      { bone: thigh + 1 },
    );
  }
}

type SoleStation = readonly [z: number, top: number, bottom: number, width: number];
export function addShoes(sculpt: Sculpt): void {
  for (const [i, side] of SIDES.entries()) {
    const x = side * HIP_M;
    sculpt.onBone(thighOf(i) + 2);
    const last = (stations: readonly SoleStation[], segments: number) =>
      loft(
        domed(
          smoothStations(
            stations.map(([z, top, bottom, width]) => ({ z, top, bottom, width })),
            3,
          ).map((s) =>
            ring(
              vec(x, (s.top + s.bottom) / 2, s.z),
              X_AXIS,
              Y_AXIS,
              s.width,
              (s.top - s.bottom) / 2,
              { power: 2.7, segments },
            ),
          ),
          0.02,
          0.028,
          3,
        ),
      );
    sculpt.add(
      last(
        [
          [0.15, 0.17, 0.04, 0.066],
          [0.1, 0.225, 0.04, 0.098],
          [0.02, 0.235, 0.04, 0.112],
          [-0.08, 0.195, 0.04, 0.118],
          [-0.18, 0.158, 0.04, 0.122],
          [-0.26, 0.128, 0.04, 0.108],
          [-0.3, 0.1, 0.045, 0.078],
        ],
        18,
      ),
      PAINT.ink,
    );
    sculpt.add(
      place(
        lathe(
          [
            [0.13, 0.112],
            [0.2, 0.118],
            [0.262, 0.12],
          ],
          { segments: 18, steps: 2, end: 0.01 },
        ),
        { at: [x, 0, 0.018] },
      ),
      PAINT.ink,
    );
    sculpt.add(
      last(
        [
          [0.155, 0.055, 0, 0.075],
          [0.1, 0.055, 0, 0.108],
          [0, 0.052, 0, 0.12],
          [-0.12, 0.052, 0, 0.13],
          [-0.22, 0.056, 0, 0.128],
          [-0.3, 0.064, 0.006, 0.092],
        ],
        16,
      ),
      PAINT.cream,
    );
    for (const [y, z] of [
      [0.226, -0.062],
      [0.2, -0.108],
    ] as const)
      sculpt.add(
        place(roundedBox(0.1, 0.018, 0.024, 0.008, 1), { at: [x, y, z], turn: [-0.55, 0, 0] }),
        PAINT.cream,
      );
  }
}

/** Neck, hands and the two raised fingers of the photo pose. */
export function addSkin(sculpt: Sculpt): void {
  const glow = -0.7;
  sculpt.add(
    lathe(
      [
        [1.62, 0.108],
        [1.82, 0.1],
      ],
      { segments: 16, steps: 1 },
    ),
    PAINT.skin,
    { glow, bone: BONE.chest },
  );
  for (const [i, side] of SIDES.entries()) {
    const x = side * SHOULDER_M;
    const bone = armOf(i) + 2;
    sculpt.add(place(ellipsoid(0.08, 0.096, 0.07, 14, 10), { at: [x, 0.945, 0] }), PAINT.skin, {
      glow,
      bone,
    });
    sculpt.add(
      place(ellipsoid(0.03, 0.054, 0.032, 10, 8), {
        at: [x - side * 0.066, 0.962, -0.022],
        turn: [0.25, 0, -side * 0.5],
      }),
      PAINT.skin,
      { glow, bone },
    );
  }
  for (const lean of [-1, 1])
    sculpt.add(
      tube(
        [vec(SHOULDER_M + lean * 0.022, 0.9, 0), vec(SHOULDER_M + lean * 0.062, 0.74, 0)],
        [0.027, 0.023],
        { segments: 8, steps: 3 },
      ),
      PAINT.skin,
      { glow, bone: BONE.fingers },
    );
}

export function addZip(sculpt: Sculpt): void {
  const line = [0.96, 1.1, 1.2, 1.3, 1.4, 1.5, 1.58].map((y) => onCoat(0, y));
  sculpt.onBone(BONE.chest);
  sculpt.add(tube(line, 0.0125, { segments: 6, steps: 16 }), PAINT.cream);
  sculpt.add(
    place(roundedBox(0.026, 0.046, 0.016, 0.006, 1), {
      at: onCoat(0, 1.5).add(vec(0, -0.02, -0.012)),
    }),
    PAINT.saffron,
  );
}
export function addButtons(sculpt: Sculpt, seam: string, button: string = PAINT.cream): void {
  const line = [0.96, 1.1, 1.2, 1.3, 1.4, 1.5, 1.58].map((y) => onCoat(0.012, y));
  sculpt.onBone(BONE.chest);
  sculpt.add(tube(line, 0.008, { segments: 6, steps: 16 }), seam);
  for (const y of [1.08, 1.22, 1.36, 1.5])
    sculpt.add(place(ellipsoid(0.022, 0.022, 0.014, 12, 8), { at: onCoat(0, y) }), button);
}

export function addScarf(sculpt: Sculpt): void {
  sculpt.onBone(BONE.scarf);
  for (const [y, reach, r, tilt, z, paint] of [
    [1.692, 0.196, 0.08, 0.14, -0.004, PAINT.pink],
    [1.752, 0.18, 0.068, -0.05, 0.004, '#E45C8E'],
  ] as const) {
    const points = Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      return vec(
        Math.sin(a) * reach * 1.02,
        y - Math.cos(a) * tilt * reach + 0.008 * Math.sin(a * 3),
        z - Math.cos(a) * reach * 0.95,
      );
    });
    sculpt.add(
      tube(points, (t) => r * (1 + 0.07 * Math.sin(t * Math.PI * 6)), {
        closed: true,
        segments: 12,
        steps: 34,
      }),
      paint,
    );
  }
  sculpt.add(place(ellipsoid(0.075, 0.07, 0.065, 14, 10), { at: [0.13, 1.715, 0.17] }), '#C33A6C');
}

/** Straps lie over the shoulders whether a bag or a basket hangs on them. */
export function addStraps(sculpt: Sculpt, paint: string, basket: boolean): void {
  sculpt.onBone(BONE.bag);
  for (const s of SIDES)
    sculpt.add(
      tube(
        basket
          ? [
              vec(s * 0.1, 1.5, 0.24),
              vec(s * 0.155, 1.675, 0.1),
              vec(s * 0.18, 1.652, -0.09),
              vec(s * 0.19, 1.52, -0.206),
              vec(s * 0.21, 1.37, -0.222),
              vec(s * 0.262, 1.24, -0.145),
              vec(s * 0.27, 1.17, 0.06),
              vec(s * 0.13, 1.14, 0.29),
            ]
          : [
              vec(s * 0.13, 1.6, 0.24),
              vec(s * 0.165, 1.685, 0.09),
              vec(s * 0.18, 1.652, -0.09),
              vec(s * 0.19, 1.52, -0.206),
              vec(s * 0.21, 1.37, -0.222),
              vec(s * 0.265, 1.24, -0.145),
              vec(s * 0.3, 1.2, 0.02),
              vec(s * 0.25, 1.2, 0.24),
            ],
        basket ? 0.032 : 0.034,
        { segments: 8, steps: 28, flatten: 0.42, power: 2.6 },
      ),
      paint,
    );
}

const diamond = (w: number, h: number) =>
  new Shape([new Vector2(0, h), new Vector2(w, 0), new Vector2(0, -h), new Vector2(-w, 0)]);

/** Saffron backpack with a woven band, a rolled mat and a flag pole. */
export interface BagPaint {
  main: string;
  lid: string;
  dark: string;
}
export const SAFFRON_BAG: BagPaint = { main: PAINT.bag, lid: PAINT.bagLid, dark: PAINT.bagDark };

export function addBackpack(sculpt: Sculpt, bag: BagPaint): void {
  sculpt.onBone(BONE.bag);
  const box = (
    rows: readonly (readonly [y: number, a: number, b: number, z: number])[],
    power: number,
    segments: number,
    ends: readonly [number, number],
    steps = 0,
  ) => {
    const stations = rows.map(([y, a, b, z]) => ({ y, a, b, z }));
    return loft(
      domed(
        (steps ? smoothStations(stations, steps) : stations).map((s) =>
          ring(vec(0, s.y, s.z), X_AXIS, Z_AXIS, s.a, s.b, { power, segments }),
        ),
        ...ends,
        3,
      ),
    );
  };
  sculpt.add(
    box(
      [
        [1.03, 0.2, 0.105, 0.4],
        [1.09, 0.236, 0.145, 0.405],
        [1.3, 0.25, 0.16, 0.41],
        [1.52, 0.244, 0.152, 0.405],
        [1.66, 0.216, 0.125, 0.395],
        [1.72, 0.17, 0.09, 0.385],
      ],
      3.4,
      26,
      [0.025, 0.03],
      4,
    ),
    bag.main,
  );
  sculpt.add(
    box(
      [
        [1.52, 0.252, 0.162, 0.408],
        [1.6, 0.25, 0.158, 0.406],
        [1.68, 0.222, 0.132, 0.396],
        [1.735, 0.165, 0.088, 0.385],
      ],
      3.2,
      26,
      [0.012, 0.022],
    ),
    bag.lid,
  );
  sculpt.add(
    box(
      [
        [1.1, 0.16, 0.05, 0.555],
        [1.17, 0.178, 0.066, 0.555],
        [1.3, 0.178, 0.066, 0.555],
        [1.385, 0.16, 0.05, 0.555],
      ],
      3.4,
      22,
      [0.02, 0.02],
    ),
    bag.dark,
  );
  sculpt.add(place(roundedBox(0.366, 0.092, 0.05, 0.014, 2), { at: [0, 1.292, 0.6] }), PAINT.pink);
  for (let i = -2; i <= 2; i++)
    for (const [size, paint, z] of [
      [1, PAINT.saffron, 0.6265],
      [0.5, PAINT.indigo, 0.6305],
    ] as const)
      sculpt.add(
        place(plate(diamond(0.034 * size, 0.037 * size), 0.006, 0), { at: [i * 0.0735, 1.292, z] }),
        paint,
      );
  for (const s of SIDES) {
    sculpt.add(
      tube(
        [
          vec(s * 0.125, 1.735, 0.47),
          vec(s * 0.13, 1.66, 0.545),
          vec(s * 0.13, 1.54, 0.572),
          vec(s * 0.128, 1.45, 0.572),
        ],
        0.02,
        { segments: 8, steps: 14, flatten: 0.5 },
      ),
      bag.dark,
    );
    sculpt.add(
      place(roundedBox(0.055, 0.048, 0.022, 0.01, 1), { at: [s * 0.128, 1.44, 0.578] }),
      PAINT.ink,
    );
  }
  const [y, z] = [1.835, 0.42];
  sculpt.add(
    place(
      lathe(
        [
          [-0.29, 0.103],
          [0.29, 0.103],
        ],
        { start: 0.012, end: 0.012, segments: 22, steps: 1 },
      ),
      { at: [0, y, z], turn: [0, 0, Math.PI / 2] },
    ),
    PAINT.mat,
  );
  for (const s of SIDES) {
    sculpt.add(
      place(torus(0.06, 0.011, 6, 20), { at: [s * 0.301, y, z], turn: [0, Math.PI / 2, 0] }),
      PAINT.matDark,
    );
    sculpt.add(
      place(ellipsoid(0.014, 0.026, 0.026, 10, 8), { at: [s * 0.3, y, z] }),
      PAINT.matDark,
    );
    sculpt.add(
      place(torus(0.106, 0.016, 8, 22), { at: [s * 0.15, y, z], turn: [0, Math.PI / 2, 0] }),
      PAINT.ink,
    );
  }
  sculpt.add(
    tube([vec(-0.2, 1.2, 0.5), vec(-0.3, 1.75, 0.53), vec(-0.43, 2.4, 0.6)], 0.0155, {
      segments: 8,
      steps: 6,
    }),
    PAINT.wood,
  );
  sculpt.add(
    place(ellipsoid(0.03, 0.03, 0.03, 12, 8), { at: [-0.434, 2.425, 0.603] }),
    PAINT.saffron,
  );
}

export const CANE_DARK = '#B57F3F';
/** Bamboo back basket with corn or flowers. */
export function addBasket(sculpt: Sculpt, load: 'corn' | 'flowers'): void {
  sculpt.onBone(BONE.bag);
  const [cane, caneDark, z] = ['#D9A35C', CANE_DARK, 0.42] as const;
  sculpt.add(
    place(
      lathe(
        [
          [1.0, 0.16],
          [1.08, 0.176],
          [1.3, 0.205],
          [1.52, 0.246],
          [1.6, 0.258],
        ],
        { segments: 22, steps: 2, start: 0.02 },
      ),
      { at: [0, 0, z] },
    ),
    cane,
  );
  for (const [y, r] of [
    [1.06, 0.177],
    [1.24, 0.2],
    [1.42, 0.232],
    [1.6, 0.262],
  ] as const)
    sculpt.add(place(torus(r, 0.017, 7, 24).rotateX(Math.PI / 2), { at: [0, y, z] }), caneDark);
  for (let i = 0; i < 12; i++) {
    const [s, c] = [Math.sin((i / 6) * Math.PI), Math.cos((i / 6) * Math.PI)];
    const rib = [
      [1.05, 0.17],
      [1.3, 0.207],
      [1.58, 0.258],
    ].map(([y, r]) => vec(s * r!, y!, z + c * r!));
    sculpt.add(tube(rib, 0.011, { segments: 5, steps: 4 }), caneDark);
  }
  const leaf = '#5F9E63';
  sculpt.add(
    place(ellipsoid(0.235, 0.05, 0.235, 18, 8), { at: [0, 1.6, z] }),
    load === 'corn' ? '#8FB65A' : leaf,
  );
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const r = (0.03 + 0.055 * Math.sqrt(i)) * 1.1;
    const from = vec(Math.sin(a) * r, 1.6, z + Math.cos(a) * r);
    const up = vec(Math.sin(a) * 0.32, 1, Math.cos(a) * 0.32).normalize();
    if (load === 'corn') {
      const cob: LatheStation[] = [
        [0, 0.03],
        [0.07, 0.043],
        [0.17, 0.036],
        [0.23, 0.014],
      ];
      sculpt.add(
        between(
          lathe(cob, { segments: 9, steps: 2, start: 0.01, end: 0.01 }),
          from,
          from.clone().add(up),
        ),
        i % 4 === 3 ? '#F2E3B3' : PAINT.saffron,
      );
    } else {
      const top = from.clone().addScaledVector(up, 0.15 + 0.05 * (i % 3));
      sculpt.add(tube([from, top], 0.008, { segments: 5, steps: 2 }), leaf);
      sculpt.add(
        place(ellipsoid(0.052, 0.044, 0.052, 9, 6), { at: top }),
        ['#F2A9C6', '#E27FA9', '#FBE6EC'][i % 3]!,
      );
    }
  }
}

/** Which cloth a vertex belongs to, for the wind in the shader. */
const CLOTH_KIND = { scarf: 1, flag: 2 } as const;
interface ClothSheet {
  geometry: BufferGeometry;
  /** Distance from the fixed edge, 0–1, for every vertex. */
  along: number[];
}
/** Quads keep their own corners, so stripes have crisp borders. */
function clothSheet(
  us: readonly number[],
  vs: readonly number[],
  at: (u: number, v: number) => Vector3,
  shift: (u: number, v: number) => number,
): ClothSheet {
  const position: number[] = [];
  const along: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < us.length - 1; i++)
    for (let j = 0; j < vs.length - 1; j++) {
      const base = along.length;
      for (const [u, v] of [
        [us[i]!, vs[j]!],
        [us[i + 1]!, vs[j]!],
        [us[i + 1]!, vs[j + 1]!],
        [us[i]!, vs[j + 1]!],
      ] as const) {
        const t = u + shift(u, v);
        position.push(...at(t, v).toArray());
        along.push(t);
      }
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return { geometry, along };
}

/** Loose end of the scarf, streaming back in full wind. Chevrons as in the opening drawing. */
function scarfTail(): ClothSheet & { paint: (vertex: number) => string } {
  const [length, half] = [0.8, 0.128];
  const marks = [0.184, 0.408, 0.633];
  const us = [
    0,
    0.08,
    ...marks.flatMap((m, i) => [m - 0.022, m + 0.022, m + (i < 2 ? 0.112 : 0.13)]),
    0.88,
    1,
  ];
  const vs = [0, 0.25, 0.5, 0.75, 1];
  const cloth = clothSheet(
    us,
    vs,
    (u, v) => {
      const w = (v - 0.5) * 2;
      const run = u * length;
      return vec(
        0.13 + 0.24 * smooth(0, 0.34, u) + u * 0.13 + w * 0.03,
        1.715 + w * half * (0.62 + 0.38 * smooth(0, 0.25, u)),
        0.17 + run + w * 0.05 * u,
      );
    },
    (u, v) => 0.11 * (Math.abs(v - 0.5) * 2 - 0.5) * smooth(0, 0.12, u) * (1 - smooth(0.8, 1, u)),
  );
  const cells = vs.length - 1;
  const striped = (u: number) => marks.some((m) => u > m - 0.022 - 1e-6 && u < m + 0.022 - 1e-6);
  return {
    ...cloth,
    paint: (vertex) => (striped(us[Math.floor(vertex / 4 / cells)]!) ? PAINT.saffron : PAINT.pink),
  };
}

function flagCloth(): ClothSheet & { paint: (vertex: number) => string } {
  const us = Array.from({ length: 11 }, (_, i) => i / 10);
  const vs = [0, 0.39, 0.66, 1];
  const cloth = clothSheet(
    us,
    vs,
    (u, v) => {
      const y = mix(2.02, 2.385, v);
      const k = (y - 1.75) / 0.65;
      return vec(mix(-0.3, -0.43, k) - 0.01 - u * 0.14, y - u * 0.03, mix(0.53, 0.6, k) + u * 0.62);
    },
    () => 0,
  );
  return {
    ...cloth,
    paint: (vertex) => (Math.floor(vertex / 4) % 3 === 1 ? PAINT.cream : PAINT.pink),
  };
}

export function addCloth(sculpt: Sculpt, kind: keyof typeof CLOTH_KIND): void {
  const { geometry, along, paint } = kind === 'scarf' ? scarfTail() : flagCloth();
  sculpt.add(backed(geometry), (_x, _y, _z, vertex) => paint(vertex % along.length), {
    bone: kind === 'scarf' ? BONE.scarf : BONE.bag,
    cloth: { kind: CLOTH_KIND[kind], along: [...along, ...along] },
  });
}
