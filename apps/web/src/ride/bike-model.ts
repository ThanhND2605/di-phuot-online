import { BoxGeometry, Group, LatheGeometry, Mesh, Quaternion, Shape, Euler, Vector2 } from 'three';
import type { BufferGeometry, Vector3 } from 'three';
import { PAINT } from '../look/paint';
import {
  between,
  cylinder,
  divide,
  domed,
  ellipsoid,
  lathe,
  loft,
  mix,
  place,
  plate,
  ring,
  roundedBox,
  Sculpt,
  sheet,
  smoothStations,
  torus,
  tube,
  vec,
  withFineness,
  X_AXIS,
  Y_AXIS,
} from '../look/shapes';
import { ToonMaterial } from '../look/toon';
import type { RidePoints } from '../people/skeleton';

/** Metres per unit of the opening drawing, whose bike is seen from the right. */
const U = 1.34 / 104;
/** From the drawing (x forward, y down) to the bike; `side` is metres to the right. */
const P = (x: number, y: number, side = 0): Vector3 => vec(side, -y * U, -(x - 2) * U);
const SIDES = [-1, 1] as const;
const DEG = Math.PI / 180;
export const WHEEL_RADIUS_M = 0.348;

const FRONT_AXLE = P(54, -27);
const REAR_AXLE = P(-50, -27);
const STEERING_HEAD = P(34, -96);

export const BIKE_SEATS = {
  rider: {
    seat: P(-13, -80),
    grips: [P(15.6, -120, -0.405), P(15.6, -120, 0.405)],
    pegs: [P(5, -20.5, -0.235), P(5, -20.5, 0.235)],
  },
  // The hands hold on to the rider in front.
  pillion: {
    seat: P(-52, -85),
    grips: [vec(-0.27, 1.42, P(-24, 0).z), vec(0.27, 1.42, P(-24, 0).z)],
    pegs: [P(-34, -26, -0.3), P(-34, -26, 0.3)],
  },
} as const satisfies Record<string, RidePoints>;

type HullStation = readonly [x: number, top: number, bottom: number, halfWidth: number];
/** Body panel from stations along the drawing, each a rounded cross section. */
function hull(
  stations: readonly HullStation[],
  { power = 2.6, segments = 18, start = 0.02, end = 0.02 } = {},
): BufferGeometry {
  const rings = smoothStations(
    stations.map(([x, top, bottom, width]) => ({ x, top, bottom, width })),
    4,
  ).map((s) =>
    ring(P(s.x, (s.top + s.bottom) / 2), X_AXIS, Y_AXIS, s.width, ((s.bottom - s.top) / 2) * U, {
      power,
      segments,
    }),
  );
  return loft(domed(rings, start, end, 3));
}
/** Straight rod between two places. */
const rod = (a: Vector3, b: Vector3, radius: number, sides = 10) => {
  const length = a.distanceTo(b);
  return between(cylinder(radius, radius, length, sides).translate(0, length / 2, 0), a, b);
};

function addWheel(sculpt: Sculpt): void {
  sculpt.add(
    torus(0.288, 0.06, 10, 28)
      .rotateY(Math.PI / 2)
      .scale(1.18, 1, 1),
    PAINT.tire,
  );
  const [inner, outer, w] = [0.196, 0.238, 0.05];
  const rim = new LatheGeometry(
    [
      [inner, -w],
      [outer, -w],
      [outer + 0.006, -w * 0.4],
      [outer + 0.006, w * 0.4],
      [outer, w],
      [inner, w],
      [inner, -w],
    ].map(([x, y]) => new Vector2(x, y)),
    divide(28, 14),
  ).rotateZ(Math.PI / 2);
  sculpt.add(rim, PAINT.chrome);
  sculpt.add(cylinder(0.2, 0.2, 0.03, 28).rotateZ(Math.PI / 2), PAINT.rim);
  // Thick spokes: thin ones would flicker at a distance.
  for (let i = 0; i < 4; i++)
    sculpt.add(
      place(roundedBox(0.052, 0.4, 0.026, 0.008, 1), { turn: [(i * Math.PI) / 4, 0, 0] }),
      PAINT.chrome,
    );
  sculpt.add(cylinder(0.064, 0.064, 0.15, 18).rotateZ(Math.PI / 2), PAINT.chrome);
  sculpt.add(cylinder(0.03, 0.03, 0.2, 10).rotateZ(Math.PI / 2), PAINT.steel);
}

type Stroke = readonly (readonly [number, number])[];
/** Letters in a cell 1 high, drawn as strokes so that the plate needs no picture file or canvas. */
const GLYPHS: Record<string, { width: number; strokes: readonly Stroke[] }> = {
  '2': {
    width: 0.62,
    strokes: [
      [
        [0.02, 0.76],
        [0.14, 0.95],
        [0.45, 0.95],
        [0.58, 0.74],
        [0.48, 0.5],
        [0.03, 0.03],
        [0.62, 0.03],
      ],
    ],
  },
  '3': {
    width: 0.62,
    strokes: [
      [
        [0.03, 0.88],
        [0.2, 0.97],
        [0.46, 0.93],
        [0.56, 0.75],
        [0.42, 0.55],
        [0.22, 0.53],
      ],
      [
        [0.42, 0.53],
        [0.6, 0.3],
        [0.48, 0.07],
        [0.2, 0.02],
        [0.02, 0.13],
      ],
    ],
  },
  P: {
    width: 0.58,
    strokes: [
      [
        [0.05, 0],
        [0.05, 0.97],
        [0.42, 0.95],
        [0.58, 0.72],
        [0.42, 0.45],
        [0.05, 0.43],
      ],
    ],
  },
  H: {
    width: 0.62,
    strokes: [
      [
        [0.05, 0],
        [0.05, 1],
      ],
      [
        [0.57, 0],
        [0.57, 1],
      ],
      [
        [0.05, 0.5],
        [0.57, 0.5],
      ],
    ],
  },
  Ư: {
    width: 0.74,
    strokes: [
      [
        [0.05, 1],
        [0.05, 0.25],
        [0.2, 0.03],
        [0.4, 0.03],
        [0.56, 0.25],
        [0.56, 1],
      ],
      [
        [0.56, 0.86],
        [0.72, 0.92],
        [0.76, 1.1],
      ],
    ],
  },
  Ợ: {
    width: 0.76,
    strokes: [
      [
        [0.3, 0.97],
        [0.08, 0.78],
        [0.05, 0.5],
        [0.08, 0.22],
        [0.3, 0.03],
        [0.52, 0.22],
        [0.55, 0.5],
        [0.52, 0.78],
        [0.3, 0.97],
      ],
      [
        [0.5, 0.86],
        [0.7, 0.92],
        [0.74, 1.1],
      ],
      [
        [0.25, -0.2],
        [0.35, -0.2],
      ],
    ],
  },
  T: {
    width: 0.58,
    strokes: [
      [
        [0, 0.96],
        [0.58, 0.96],
      ],
      [
        [0.29, 0.96],
        [0.29, 0],
      ],
    ],
  },
};
function addText(
  sculpt: Sculpt,
  text: string,
  {
    y,
    height,
    thick,
    onPlate,
  }: {
    y: number;
    height: number;
    thick: number;
    onPlate: (geometry: BufferGeometry) => BufferGeometry;
  },
): void {
  const gap = 0.2;
  const glyphs = [...text].map((letter) => GLYPHS[letter]!);
  const width = glyphs.reduce((sum, glyph) => sum + glyph.width + gap, -gap);
  let x = -width / 2;
  for (const { width: advance, strokes } of glyphs) {
    for (const stroke of strokes)
      for (let i = 0; i < stroke.length - 1; i++) {
        const [ax, ay] = stroke[i]!;
        const [bx, by] = stroke[i + 1]!;
        const length = Math.hypot(bx - ax, by - ay) * height;
        sculpt.add(
          onPlate(
            place(new BoxGeometry(length + thick * 0.8, thick, 0.004), {
              at: [(x + (ax + bx) / 2) * height, y + ((ay + by) / 2) * height, 0.0125],
              turn: [0, 0, Math.atan2(by - ay, bx - ax)],
            }),
          ),
          PAINT.indigo,
        );
      }
    x += advance + gap;
  }
}

function addPlate(sculpt: Sculpt): void {
  const at = P(-93.9, -45.8);
  // Seen from behind, so its front looks along +Z.
  const onPlate = (geometry: BufferGeometry) => place(geometry, { at, turn: [-0.26, 0, 0] });
  sculpt.add(onPlate(roundedBox(0.292, 0.215, 0.018, 0.009, 2)), PAINT.indigo);
  sculpt.add(onPlate(roundedBox(0.268, 0.191, 0.022, 0.006, 1)), PAINT.paper);
  addText(sculpt, '23', { y: 0.017, height: 0.057, thick: 0.0125, onPlate });
  addText(sculpt, 'PHƯỢT', { y: -0.066, height: 0.054, thick: 0.0115, onPlate });
}

function addFrame(sculpt: Sculpt, main: string, dark: string): void {
  // Tail and flanks.
  sculpt.add(
    hull(
      [
        [-91, -68, -62, 0.05],
        [-84, -71, -57, 0.088],
        [-70, -74, -50, 0.118],
        [-50, -76, -44, 0.142],
        [-30, -76, -39, 0.152],
        [-12, -73, -38, 0.146],
        [2, -68, -44, 0.126],
        [9, -64, -52, 0.095],
      ],
      { start: 0.03, end: 0.03, segments: 22 },
    ),
    main,
  );
  sculpt.add(
    hull(
      [
        [-82, -58, -54, 0.082],
        [-64, -56, -46, 0.124],
        [-42, -53, -40, 0.152],
        [-20, -50, -37, 0.158],
        [0, -53, -43, 0.134],
      ],
      { power: 3 },
    ),
    dark,
  );
  sculpt.add(
    hull(
      [
        [-76, -65.5, -63.5, 0.108],
        [-58, -64, -60, 0.139],
        [-36, -62, -57.5, 0.156],
        [-14, -60, -57, 0.153],
      ],
      { power: 5, segments: 14, start: 0.01, end: 0.01 },
    ),
    PAINT.cream,
  );
  // Seat for two.
  sculpt.add(
    hull(
      [
        [-83, -77, -68, 0.09],
        [-76, -82, -70, 0.132],
        [-60, -85.5, -72, 0.16],
        [-40, -85, -72, 0.168],
        [-20, -80.5, -70, 0.156],
        [-4, -75, -66, 0.128],
        [8, -70, -62, 0.09],
      ],
      { power: 2.8, start: 0.03, end: 0.03, segments: 20 },
    ),
    PAINT.ink,
  );
  sculpt.add(
    tube(
      [
        P(-58, -75, 0.17),
        P(-78, -78, 0.165),
        P(-92, -80, 0.1),
        P(-94, -80.5, 0),
        P(-92, -80, -0.1),
        P(-78, -78, -0.165),
        P(-58, -75, -0.17),
      ],
      0.016,
      { segments: 8, steps: 26 },
    ),
    PAINT.chrome,
  );
  // Leg shield, curved round the shins.
  const shield = smoothStations(
    [
      [33, -99, 4, 0.12],
      [40, -86, 5.5, 0.19],
      [41, -70, 6.5, 0.232],
      [36, -55, 7, 0.236],
      [26, -42, 6.5, 0.206],
      [13, -32, 5.5, 0.166],
      [2, -28, 4.5, 0.13],
    ].map(([x, y, depth, width]) => ({ x: x!, y: y!, depth: depth!, width: width! })),
    4,
  );
  const shieldRings = shield.map((s, i) => {
    const a = shield[Math.max(0, i - 1)]!;
    const b = shield[Math.min(shield.length - 1, i + 1)]!;
    const along = P(b.x, b.y).sub(P(a.x, a.y)).normalize();
    const points = ring(P(s.x, s.y), X_AXIS, vec(0, -along.z, along.y), s.width, s.depth * U, {
      power: 3.4,
      segments: 26,
    });
    for (const p of points) p.z += 0.1 * (p.x / s.width) ** 2 * (s.width / 0.236);
    return points;
  });
  sculpt.add(loft(domed(shieldRings, 0.025, 0.02, 3)), main);
  sculpt.add(
    hull(
      [
        [2, -66, -40, 0.09],
        [14, -56, -38, 0.084],
        [24, -64, -42, 0.086],
        [34, -92, -56, 0.084],
      ],
      { segments: 14 },
    ),
    dark,
  );
  for (const [size, paint, lift] of [
    [0.074, PAINT.saffron, 0],
    [0.046, PAINT.indigo, 0.006],
    [0.02, PAINT.cream, 0.012],
  ] as const) {
    const diamond = new Shape([
      new Vector2(0, size * 1.15),
      new Vector2(size, 0),
      new Vector2(0, -size * 1.15),
      new Vector2(-size, 0),
    ]);
    sculpt.add(
      place(plate(diamond, 0.02, 0.004), {
        at: P(47, -66).add(vec(0, 0, -0.004 - lift)),
        turn: [0.07, 0, 0],
      }),
      paint,
    );
  }
  addEngine(sculpt, dark);
  // Rear mudguard, lamp and plate: what the player looks at all day.
  sculpt.add(
    hull(
      [
        [-92, -58, -54.5, 0.09],
        [-84, -60, -54, 0.1],
        [-70, -58, -50, 0.095],
        [-58, -56, -48, 0.09],
      ],
      { power: 3, segments: 14 },
    ),
    PAINT.ink,
  );
  const [hinge, tip] = [P(-88, -58), P(-93.5, -45)];
  const flap = hinge.distanceTo(tip);
  sculpt.add(
    between(roundedBox(0.13, flap, 0.03, 0.014, 1).translate(0, flap / 2, 0), hinge, tip),
    PAINT.ink,
  );
  sculpt.add(place(roundedBox(0.23, 0.115, 0.1, 0.042, 4), { at: P(-91.5, -66.5) }), PAINT.red);
  sculpt.add(
    place(roundedBox(0.19, 0.078, 0.06, 0.03, 3), { at: P(-95, -66.5) }),
    PAINT.tailLight,
    { glow: 0.9 },
  );
  addPlate(sculpt);
}

function addEngine(sculpt: Sculpt, dark: string): void {
  sculpt.add(place(roundedBox(0.235, 0.26, 0.5, 0.07), { at: P(-4, -30) }), PAINT.steel);
  sculpt.add(
    place(roundedBox(0.19, 0.17, 0.22, 0.05), { at: P(22, -35), turn: [0.25, 0, 0] }),
    PAINT.chrome,
  );
  for (let i = 0; i < 3; i++)
    sculpt.add(
      place(roundedBox(0.206, 0.186, 0.02, 0.01, 1), {
        at: P(16 + i * 5, -34 - i * 1.4),
        turn: [0.25, 0, 0],
      }),
      PAINT.steel,
    );
  for (const s of SIDES) {
    const turn = [0, 0, (-s * Math.PI) / 2] as const;
    sculpt.add(
      place(
        lathe(
          [
            [0, 0.112],
            [0.022, 0.112],
            [0.036, 0.096],
          ],
          { end: 0.004, segments: 22, steps: 2 },
        ),
        { at: P(-14, -30, s * 0.112), turn },
      ),
      PAINT.chrome,
    );
    sculpt.add(
      place(
        lathe(
          [
            [0, 0.05],
            [0.014, 0.05],
          ],
          { end: 0.01, segments: 14, steps: 1 },
        ),
        { at: P(-14, -30, s * 0.146), turn },
      ),
      PAINT.steel,
    );
    sculpt.add(
      place(
        lathe(
          [
            [0, 0.066],
            [0.02, 0.064],
          ],
          { end: 0.008, segments: 16, steps: 1 },
        ),
        { at: P(8, -29, s * 0.112), turn },
      ),
      PAINT.rim,
    );
    sculpt.add(
      place(roundedBox(0.17, 0.042, 0.075, 0.018), { at: P(5, -20.5, s * 0.235) }),
      PAINT.ink,
    );
    sculpt.add(
      place(roundedBox(0.13, 0.036, 0.06, 0.016), { at: P(-34, -25, s * 0.2) }),
      PAINT.ink,
    );
    // Shock absorbers outside the flanks, as on real underbones.
    const [a, b] = [P(-50, -28, s * 0.172), P(-43.5, -57, s * 0.178)];
    const length = a.distanceTo(b);
    sculpt.add(rod(a, b, 0.017, 8), PAINT.steel);
    sculpt.add(
      between(
        lathe(
          [
            [length * 0.56, 0.036],
            [length * 0.9, 0.034],
          ],
          { start: 0.004, end: 0.012, steps: 1, segments: 12 },
        ),
        a,
        b,
      ),
      PAINT.chrome,
    );
    for (let i = 0; i < 4; i++)
      sculpt.add(
        between(
          torus(0.034, 0.0125, 6, 14)
            .rotateX(Math.PI / 2)
            .translate(0, 0.066 + i * 0.044, 0),
          a,
          b,
        ),
        PAINT.saffron,
      );
    for (const [joint, r] of [
      [a, 0.036],
      [b, 0.032],
    ] as const)
      sculpt.add(
        place(ellipsoid(0.022, r, r, 10, 8), { at: joint.clone().add(vec(s * 0.022, 0, 0)) }),
        PAINT.ink,
      );
    sculpt.add(
      tube([P(-12, -28, s * 0.1), P(-32, -28, s * 0.115), P(-50, -27, s * 0.115)], 0.022, {
        segments: 8,
      }),
      PAINT.steel,
    );
    sculpt.add(
      tube([P(-82, -62, s * 0.06), P(-84, -62, s * 0.155)], 0.01, { segments: 6 }),
      PAINT.ink,
    );
    sculpt.add(
      place(ellipsoid(0.036, 0.03, 0.04, 12, 8), { at: P(-85, -62, s * 0.18) }),
      PAINT.amber,
      {
        glow: 0.25,
      },
    );
  }
  sculpt.add(
    place(roundedBox(0.03, 0.085, 0.46, 0.014), { at: P(-31, -29, -0.145), turn: [0.03, 0, 0] }),
    dark,
  );
  addExhaust(sculpt);
}

function addExhaust(sculpt: Sculpt): void {
  sculpt.add(
    tube(
      [
        P(28, -30, 0.05),
        P(26, -18, 0.13),
        P(10, -13.6, 0.18),
        P(-12, -15.6, 0.222),
        P(-30, -21.4, 0.262),
      ],
      0.027,
      { segments: 9, steps: 20 },
    ),
    PAINT.chrome,
  );
  sculpt.add(
    tube(
      [P(-22, -19, 0.248), P(-30, -21.4, 0.262), P(-56, -28.4, 0.27), P(-79, -34.6, 0.272)],
      [0.033, 0.058, 0.064, 0.055],
      { segments: 14, steps: 10, cap: 0.02 },
    ),
    PAINT.chrome,
  );
  // Heat shield round the outer half of the silencer.
  const [a, b] = [P(-38, -23.6, 0.265), P(-70, -32.2, 0.271)];
  const along = b.clone().sub(a).normalize();
  const up = vec(0, along.z, -along.y);
  if (up.y < 0) up.negate();
  const rows = Array.from({ length: 9 }, (_, i) => {
    const center = a.clone().lerp(b, i / 8);
    const lifted = i > 0 && i < 8;
    return Array.from({ length: 11 }, (_, j) => {
      const angle = mix(-72, 86, j / 10) * DEG;
      const r = lifted && j > 0 && j < 10 ? 0.073 : 0.054;
      return center
        .clone()
        .addScaledVector(X_AXIS, Math.cos(angle) * r)
        .addScaledVector(up, Math.sin(angle) * r);
    });
  });
  sculpt.add(sheet(rows, a.clone().lerp(b, 0.5)), PAINT.steel);
  for (let i = 0; i < 3; i++)
    sculpt.add(
      place(roundedBox(0.012, 0.018, 0.075, 0.005, 1), {
        at: a
          .clone()
          .lerp(b, 0.24 + i * 0.26)
          .add(vec(0.0715, 0.004, 0)),
        turn: [Math.atan2(along.y, -along.z) + Math.PI, 0, 0],
      }),
      PAINT.ink,
    );
  sculpt.add(
    tube([P(-79, -34.6, 0.272), P(-83, -35.7, 0.272)], 0.031, {
      segments: 10,
      steps: 2,
      cap: 0.004,
    }),
    PAINT.ink,
  );
}

function addSteering(sculpt: Sculpt, main: string): void {
  for (const s of SIDES) {
    sculpt.add(rod(P(34, -96, s * 0.088), P(48, -48, s * 0.088), 0.027), PAINT.steel);
    sculpt.add(rod(P(46, -55, s * 0.088), P(54, -27, s * 0.088), 0.035), PAINT.chrome);
    sculpt.add(
      place(ellipsoid(0.04, 0.045, 0.045, 12, 8), { at: P(54, -27, s * 0.088) }),
      PAINT.steel,
    );
  }
  const steps = divide(20, 9);
  const guard = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const angle = mix(194, 45, t) * DEG;
    const out = vec(0, Math.sin(angle), -Math.cos(angle));
    return ring(
      FRONT_AXLE.clone().addScaledVector(out, 0.392),
      X_AXIS,
      out,
      0.1 * (0.8 + 0.2 * Math.sin(Math.PI * Math.min(1, t * 1.05))),
      0.056,
      { power: 2.6, segments: 16, below: 0.024 },
    );
  });
  sculpt.add(loft(domed(guard, 0.03, 0.055, 4)), main);
  sculpt.add(
    tube(
      [
        P(12, -120, 0.47),
        P(17, -120, 0.36),
        P(27, -117, 0.2),
        P(33, -106, 0.07),
        P(33, -106, -0.07),
        P(27, -117, -0.2),
        P(17, -120, -0.36),
        P(12, -120, -0.47),
      ],
      0.021,
      { segments: 8, steps: 36 },
    ),
    PAINT.ink,
  );
  for (const s of SIDES) {
    sculpt.add(
      between(
        lathe(
          [
            [0, 0.034],
            [0.155, 0.035],
          ],
          { start: 0.008, end: 0.016, steps: 1, segments: 12 },
        ),
        P(18.4, -120, s * 0.33),
        P(12.4, -120, s * 0.475),
      ),
      PAINT.tire,
    );
    sculpt.add(
      place(ellipsoid(0.03, 0.03, 0.03, 10, 8), { at: P(11.4, -120, s * 0.5) }),
      PAINT.chrome,
    );
    sculpt.add(
      tube([P(24, -117, s * 0.27), P(25, -117, s * 0.34), P(20, -117.5, s * 0.46)], 0.011, {
        segments: 6,
      }),
      PAINT.chrome,
    );
    sculpt.add(
      tube([P(25, -118, s * 0.25), P(30, -125, s * 0.36), P(34, -133, s * 0.485)], 0.0135, {
        segments: 7,
      }),
      PAINT.ink,
    );
    const spin = new Quaternion().setFromEuler(new Euler(-0.12, s * 0.42, s * -0.14));
    const mirror = P(36, -136.5, s * 0.52);
    sculpt.add(place(ellipsoid(0.12, 0.086, 0.052, 20, 12), { at: mirror, spin }), PAINT.ink);
    sculpt.add(
      place(ellipsoid(0.1, 0.067, 0.016, 20, 8), {
        at: mirror.clone().add(vec(0, 0, 0.042).applyQuaternion(spin)),
        spin,
      }),
      PAINT.mirror,
    );
    sculpt.add(
      place(ellipsoid(0.052, 0.04, 0.05, 14, 10), { at: P(43, -88, s * 0.2) }),
      PAINT.amber,
      {
        glow: 0.25,
      },
    );
  }
  sculpt.add(
    place(
      lathe(
        [
          [-0.13, 0.03],
          [-0.1, 0.1],
          [-0.03, 0.15],
          [0.05, 0.166],
          [0.1, 0.162],
        ],
        { start: 0.02, segments: 26 },
      ),
      { at: P(40, -93), turn: [-Math.PI / 2 - 0.06, 0, 0] },
    ),
    main,
  );
  sculpt.add(
    place(torus(0.147, 0.02, 10, 30), { at: P(47.6, -93.4), turn: [-0.06, 0, 0] }),
    PAINT.chrome,
  );
  sculpt.add(
    place(ellipsoid(0.143, 0.143, 0.062, 26, 14), { at: P(47.4, -93.4), turn: [-0.06, 0, 0] }),
    PAINT.headlight,
    { glow: 1 },
  );
  const dash = [0.7, 0, 0] as const;
  sculpt.add(
    place(roundedBox(0.24, 0.05, 0.13, 0.024), { at: P(34, -107), turn: dash }),
    PAINT.ink,
  );
  sculpt.add(
    place(cylinder(0.052, 0.052, 0.014, 20), { at: P(32.6, -109.4), turn: dash }),
    PAINT.cream,
    { glow: 0.5 },
  );
  sculpt.add(
    place(roundedBox(0.006, 0.006, 0.04, 0.002, 1), {
      at: P(32.2, -110.3).add(vec(0.012, 0, 0)),
      turn: [0.7, 0.6, 0],
    }),
    PAINT.red,
  );
}

export interface BikeOptions {
  main?: string;
  dark?: string;
  fineness?: number;
}

/** The underbone everybody rides, facing -Z with its wheels on the ground. */
export class BikeModel {
  readonly group = new Group();
  private readonly front = new Group();
  private readonly wheels: Mesh[];
  private readonly geometries: BufferGeometry[];
  private readonly material = new ToonMaterial({ vertexColors: true });
  private readonly axis = STEERING_HEAD.clone().sub(FRONT_AXLE).normalize();

  constructor({ main = '#E4573D', dark = '#B83C2C', fineness = 1 }: BikeOptions = {}) {
    this.geometries = withFineness(fineness, () =>
      [
        (sculpt: Sculpt) => addFrame(sculpt, main, dark),
        (sculpt: Sculpt) => addSteering(sculpt, main),
        addWheel,
      ].map((draw) => {
        const sculpt = new Sculpt();
        draw(sculpt);
        return sculpt.build();
      }),
    );
    const [frame, steering, wheel] = this.geometries.map((geometry) => () => {
      const mesh = new Mesh(geometry, this.material);
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    });
    this.wheels = [wheel!(), wheel!()];
    const [frontWheel, rearWheel] = this.wheels;
    frontWheel!.position.copy(FRONT_AXLE);
    rearWheel!.position.copy(REAR_AXLE);
    // Everything that turns with the bars hangs from the steering head.
    const turned = new Group();
    turned.position.copy(STEERING_HEAD).negate();
    turned.add(steering!(), frontWheel!);
    this.front.position.copy(STEERING_HEAD);
    this.front.add(turned);
    this.group.add(frame!(), rearWheel!, this.front);
  }

  steer(angleRad: number): void {
    this.front.quaternion.setFromAxisAngle(this.axis, angleRad);
  }
  /** Rolls on by the given distance. */
  roll(distanceM: number): void {
    for (const wheel of this.wheels) wheel.rotation.x -= distanceM / WHEEL_RADIUS_M;
  }

  dispose(): void {
    for (const geometry of this.geometries) geometry.dispose();
    this.material.dispose();
    this.group.removeFromParent();
  }
}
