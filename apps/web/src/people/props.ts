import type { QuestPerson } from '@phuot/shared';
import { Mesh, Shape, Vector2 } from 'three';
import type { BufferGeometry, Vector3 } from 'three';
import { PAINT } from '../look/paint';
import {
  ellipsoid,
  lathe,
  place,
  plate,
  roundedBox,
  Sculpt,
  torus,
  tube,
  vec,
  withFineness,
} from '../look/shapes';
import type { Triple } from '../look/shapes';
import { ToonMaterial } from '../look/toon';

export type Prop = QuestPerson['holds'];
type Hands = readonly [left: Vector3, right: Vector3];

/** A hand that rests beside the coat while the other one is busy. */
const LEFT_REST = vec(-0.36, 0.99, -0.08);
const bothUnder = (width: number, y: number, z = -0.42): Hands => [
  vec(-width, y, z),
  vec(width, y, z),
];

/** Where the hands go, in the coordinates of a standing person. */
export const PROP_HANDS: Readonly<Record<Prop, Hands>> = {
  letter: [vec(-0.3, 1.12, -0.2), vec(0.2, 1.32, -0.43)],
  honey: bothUnder(0.15, 1.2),
  cane: [LEFT_REST, vec(0.36, 1.08, -0.3)],
  books: bothUnder(0.2, 1.1, -0.4),
  sketchbook: [vec(-0.17, 1.16, -0.4), vec(0.17, 1.3, -0.45)],
  yarn: bothUnder(0.24, 1.14, -0.38),
  bowl: bothUnder(0.15, 1.2),
  flag: [LEFT_REST, vec(0.33, 1.3, -0.34)],
  phone: [LEFT_REST, vec(0.17, 1.33, -0.42)],
  postcards: [vec(-0.13, 1.2, -0.43), vec(0.15, 1.2, -0.43)],
  camera: bothUnder(0.17, 1.27, -0.42),
  seeds: bothUnder(0.14, 1.17, -0.41),
};

const star = (outer: number, inner: number): Shape =>
  new Shape(
    Array.from({ length: 10 }, (_, i) => {
      const [angle, r] = [(i / 10) * Math.PI * 2 + Math.PI / 2, i % 2 ? inner : outer];
      return new Vector2(Math.cos(angle) * r, Math.sin(angle) * r);
    }),
  );

const builders: Readonly<Record<Prop, (sculpt: Sculpt) => void>> = {
  letter(s) {
    const [paper, seal] = ['#FFFAEF', '#E4573D'];
    const at: Triple = [0.2, 1.42, -0.49];
    const turn: Triple = [-0.2, 0, 0.12];
    s.add(place(roundedBox(0.28, 0.19, 0.016, 0.006, 1), { at, turn }), paper);
    for (const side of [-1, 1])
      s.add(
        place(roundedBox(0.165, 0.012, 0.006, 0.002, 1), {
          at: [at[0] + side * 0.064, at[1] + 0.042, at[2] - 0.016],
          turn: [-0.2, 0, 0.12 + side * 0.52],
        }),
        '#D9CDB4',
      );
    s.add(place(ellipsoid(0.026, 0.026, 0.012, 10, 6), { at: [0.2, 1.425, -0.505] }), seal);
    // The mail bag on its long strap.
    s.add(
      tube(
        [
          vec(-0.36, 1.06, 0.02),
          vec(-0.2, 1.3, -0.23),
          vec(0.08, 1.58, -0.19),
          vec(0.16, 1.66, 0.02),
          vec(0.02, 1.5, 0.235),
          vec(-0.24, 1.22, 0.22),
          vec(-0.36, 1.06, 0.06),
        ],
        0.026,
        { segments: 7, steps: 30, flatten: 0.45 },
      ),
      '#7A4A2E',
    );
    s.add(place(roundedBox(0.15, 0.27, 0.36, 0.045, 3), { at: [-0.4, 0.92, 0.04] }), '#9A6238');
    s.add(place(roundedBox(0.165, 0.15, 0.375, 0.04, 3), { at: [-0.402, 1.0, 0.04] }), '#7A4A2E');
    s.add(
      place(roundedBox(0.02, 0.05, 0.06, 0.008, 1), { at: [-0.49, 0.94, 0.04] }),
      PAINT.saffron,
    );
  },
  honey(s) {
    const z = -0.47;
    s.add(
      place(
        lathe(
          [
            [1.13, 0.1],
            [1.15, 0.128],
            [1.3, 0.13],
            [1.35, 0.1],
          ],
          { segments: 22, steps: 3 },
        ),
        { at: [0, 0, z] },
      ),
      '#F0A02E',
      { glow: 0.15 },
    );
    s.add(
      place(
        lathe(
          [
            [1.345, 0.125],
            [1.36, 0.118],
            [1.41, 0.11],
            [1.425, 0.05],
          ],
          { segments: 20, steps: 2, end: 0.01 },
        ),
        { at: [0, 0, z] },
      ),
      '#FBE7B8',
    );
    s.add(place(torus(0.112, 0.012, 6, 20).rotateX(Math.PI / 2), { at: [0, 1.355, z] }), '#E4573D');
    s.add(
      place(roundedBox(0.12, 0.09, 0.012, 0.004, 1), { at: [0, 1.235, z - 0.13] }),
      PAINT.cream,
    );
    s.add(place(ellipsoid(0.026, 0.02, 0.01, 9, 6), { at: [0, 1.235, z - 0.14] }), PAINT.saffron);
  },
  cane(s) {
    s.add(
      tube(
        [
          vec(0.4, 0.02, -0.4),
          vec(0.385, 0.7, -0.36),
          vec(0.37, 1.1, -0.33),
          vec(0.36, 1.2, -0.27),
          vec(0.36, 1.14, -0.2),
        ],
        0.027,
        { segments: 8, steps: 18 },
      ),
      PAINT.wood,
    );
  },
  books(s) {
    for (const [i, paint] of ['#4F93D0', '#E4573D', '#FFC53D', '#5FB482'].entries()) {
      const [y, turn] = [1.15 + i * 0.075, [0.05, -0.07, 0.04, -0.02][i]!];
      const width = 0.42 - (i % 2) * 0.03;
      s.add(
        place(roundedBox(width, 0.07, 0.28, 0.014, 1), { at: [0, y, -0.5], turn: [0, turn, 0] }),
        paint,
      );
      s.add(
        place(roundedBox(width - 0.03, 0.044, 0.276, 0.006, 1), {
          at: [0.018, y, -0.506],
          turn: [0, turn, 0],
        }),
        PAINT.cream,
      );
    }
  },
  sketchbook(s) {
    const turn: Triple = [-0.62, 0, 0.06];
    s.add(
      place(roundedBox(0.42, 0.32, 0.024, 0.01, 1), { at: [-0.05, 1.24, -0.52], turn }),
      '#8A5A3C',
    );
    // The drawing faces the artist; passers-by see the cover with its dab of paint.
    s.add(
      place(roundedBox(0.38, 0.28, 0.012, 0.004, 1), { at: [-0.05, 1.255, -0.505], turn }),
      PAINT.paper,
    );
    s.add(
      place(ellipsoid(0.055, 0.045, 0.01, 12, 6), { at: [-0.05, 1.235, -0.535], turn }),
      '#F07F6C',
    );
    s.add(
      tube([vec(0.1, 1.31, -0.52), vec(0.22, 1.43, -0.46)], [0.007, 0.014], {
        segments: 6,
        steps: 3,
      }),
      PAINT.saffron,
    );
  },
  yarn(s) {
    const tray: Triple = [0, 1.12, -0.48];
    s.add(
      place(
        lathe(
          [
            [0, 0.17],
            [0.04, 0.21],
            [0.1, 0.235],
          ],
          { segments: 22, steps: 2 },
        ),
        { at: tray },
      ),
      '#D9A35C',
    );
    s.add(
      place(torus(0.235, 0.018, 6, 24).rotateX(Math.PI / 2), { at: [0, 1.22, -0.48] }),
      '#B57F3F',
    );
    for (const [x, y, z, paint, tilt] of [
      [-0.1, 1.27, -0.45, '#F4EAD8', 0.4],
      [0.1, 1.27, -0.46, '#E8D3A8', -0.5],
      [0, 1.28, -0.57, '#D8447A', 1.1],
      [0, 1.4, -0.49, '#6FA7D6', 0.2],
    ] as const) {
      s.add(place(ellipsoid(0.098, 0.092, 0.098, 14, 9), { at: [x, y, z] }), paint);
      for (const lean of [0, 0.7])
        s.add(
          place(torus(0.095, 0.0075, 4, 18), { at: [x, y, z], turn: [tilt + lean, lean, 0] }),
          PAINT.cream,
        );
    }
  },
  bowl(s) {
    const at: Triple = [0, 1.18, -0.48];
    s.add(
      place(
        lathe(
          [
            [0, 0.06],
            [0.03, 0.075],
            [0.08, 0.13],
            [0.14, 0.165],
          ],
          { segments: 24, steps: 3 },
        ),
        { at },
      ),
      PAINT.cream,
    );
    s.add(
      place(torus(0.162, 0.012, 6, 26).rotateX(Math.PI / 2), { at: [0, 1.32, -0.48] }),
      '#4F7FC0',
    );
    s.add(place(ellipsoid(0.15, 0.02, 0.15, 18, 6), { at: [0, 1.31, -0.48] }), '#C98F6B');
    for (const [x, z, paint] of [
      [-0.05, -0.5, '#6FA35A'],
      [0.05, -0.45, '#6FA35A'],
      [0.02, -0.54, '#FFC53D'],
    ] as const)
      s.add(place(ellipsoid(0.028, 0.012, 0.02, 8, 5), { at: [x, 1.332, z] }), paint);
  },
  flag(s) {
    s.add(
      tube([vec(0.335, 1.06, -0.36), vec(0.35, 2.02, -0.42)], 0.016, { segments: 7, steps: 3 }),
      PAINT.wood,
    );
    s.add(place(ellipsoid(0.026, 0.026, 0.026, 10, 7), { at: [0.35, 2.04, -0.42] }), PAINT.saffron);
    s.add(place(roundedBox(0.42, 0.28, 0.014, 0.005, 1), { at: [0.57, 1.86, -0.42] }), '#DA251D');
    s.add(place(plate(star(0.085, 0.034), 0.026, 0.002), { at: [0.57, 1.86, -0.42] }), '#FFDD33');
  },
  phone(s) {
    const turn: Triple = [-0.5, 0, 0];
    s.add(
      place(roundedBox(0.115, 0.2, 0.022, 0.012, 2), { at: [0.17, 1.42, -0.48], turn }),
      PAINT.ink,
    );
    s.add(
      place(roundedBox(0.098, 0.172, 0.006, 0.003, 1), { at: [0.17, 1.426, -0.469], turn }),
      '#BFE6F2',
    );
  },
  postcards(s) {
    for (const [i, [sky, land]] of [
      ['#F7A65C', '#7D5BA6'],
      ['#FFD36B', '#D8647A'],
      ['#8FC7E8', '#5FA36B'],
    ].entries()) {
      const spin = (i - 1) * -0.34;
      const [x, y, z] = [(i - 1) * 0.12, 1.37 - Math.abs(i - 1) * 0.02, -0.5 - i * 0.012];
      const turn: Triple = [-0.12, 0, spin];
      s.add(place(roundedBox(0.2, 0.27, 0.01, 0.004, 1), { at: [x, y, z], turn }), PAINT.paper);
      s.add(place(roundedBox(0.17, 0.236, 0.006, 0.002, 1), { at: [x, y, z - 0.006], turn }), sky!);
      s.add(
        place(roundedBox(0.17, 0.09, 0.006, 0.002, 1), {
          at: [x + Math.sin(spin) * 0.073, y - Math.cos(spin) * 0.073, z - 0.009],
          turn,
        }),
        land!,
      );
    }
  },
  camera(s) {
    const z = -0.44;
    s.add(place(roundedBox(0.3, 0.19, 0.12, 0.03, 3), { at: [0, 1.32, z] }), PAINT.ink);
    s.add(place(roundedBox(0.304, 0.05, 0.124, 0.014, 2), { at: [0, 1.395, z] }), PAINT.chrome);
    s.add(place(roundedBox(0.1, 0.05, 0.1, 0.014, 2), { at: [0, 1.43, z] }), PAINT.steel);
    for (const [r, thick, dz, paint] of [
      [0.076, 0.1, -0.1, PAINT.steel],
      [0.06, 0.108, -0.104, PAINT.ink],
      [0.042, 0.114, -0.106, PAINT.mirror],
    ] as const)
      s.add(
        place(
          lathe(
            [
              [-thick / 2, r],
              [thick / 2, r],
            ],
            { segments: 18, steps: 1 },
          ),
          { at: [0, 1.31, z + dz], turn: [Math.PI / 2, 0, 0] },
        ),
        paint,
      );
    for (const side of [-1, 1])
      s.add(
        tube(
          [vec(side * 0.15, 1.38, -0.42), vec(side * 0.17, 1.55, -0.24), vec(side * 0.13, 1.69, 0)],
          0.018,
          { segments: 6, steps: 10, flatten: 0.4 },
        ),
        '#8A5A3C',
      );
  },
  seeds(s) {
    const z = -0.47;
    s.add(
      place(
        lathe(
          [
            [1.1, 0.09],
            [1.13, 0.135],
            [1.22, 0.15],
            [1.31, 0.1],
            [1.345, 0.062],
            [1.4, 0.1],
          ],
          { segments: 20, steps: 3 },
        ),
        { at: [0, 0, z] },
      ),
      '#E2C394',
    );
    s.add(
      place(torus(0.066, 0.014, 6, 18).rotateX(Math.PI / 2), { at: [0, 1.345, z] }),
      PAINT.pink,
    );
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      s.add(
        place(ellipsoid(0.026, 0.026, 0.012, 8, 6), {
          at: [Math.sin(angle) * 0.036, 1.225 + Math.cos(angle) * 0.036, z - 0.152],
        }),
        '#E27FA9',
      );
    }
    s.add(place(ellipsoid(0.018, 0.018, 0.014, 8, 6), { at: [0, 1.225, z - 0.16] }), PAINT.saffron);
  },
};

/** Tool of somebody's trade, placed for the hands in PROP_HANDS. */
export function createProp(prop: Prop, fineness = 1): Mesh<BufferGeometry, ToonMaterial> {
  const sculpt = new Sculpt();
  withFineness(fineness, () => builders[prop](sculpt));
  const mesh = new Mesh(sculpt.build(), new ToonMaterial({ vertexColors: true }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
