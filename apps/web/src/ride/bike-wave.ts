import { LatheGeometry, Shape, Vector2 } from 'three';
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
  type Sculpt,
  sheet,
  smoothStations,
  torus,
  tube,
  vec,
  X_AXIS,
} from '../look/shapes';
import {
  addBars,
  addPlate,
  DEG,
  FRONT_AXLE,
  hull,
  P,
  rod,
  SIDES,
  U,
  type BikePaint,
} from './bike-parts';

export function addWaveWheel(sculpt: Sculpt): void {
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

/** The underbone of the opening picture. */
export function addWaveFrame(sculpt: Sculpt, { main, dark }: BikePaint): void {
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

export function addWaveSteering(sculpt: Sculpt, { main }: BikePaint): void {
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
  addBars(sculpt);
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
}
