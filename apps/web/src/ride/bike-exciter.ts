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
  ring,
  roundedBox,
  type Sculpt,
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

/** Thick tyres on cast wheels with five spokes. */
export function addExciterWheel(sculpt: Sculpt): void {
  sculpt.add(
    torus(0.284, 0.064, 10, 28)
      .rotateY(Math.PI / 2)
      .scale(1.45, 1, 1),
    PAINT.tire,
  );
  sculpt.add(
    torus(0.226, 0.026, 8, 28)
      .rotateY(Math.PI / 2)
      .scale(2.6, 1, 1),
    PAINT.saffron,
  );
  for (let i = 0; i < 5; i++)
    sculpt.add(
      place(roundedBox(0.05, 0.2, 0.052, 0.012, 1).translate(0, 0.115, 0), {
        turn: [(i * Math.PI * 2) / 5, 0, 0],
      }),
      PAINT.ink,
    );
  sculpt.add(cylinder(0.066, 0.066, 0.16, 16).rotateZ(Math.PI / 2), PAINT.ink);
  sculpt.add(cylinder(0.03, 0.03, 0.2, 10).rotateZ(Math.PI / 2), PAINT.chrome);
  // Brake disc.
  sculpt.add(
    cylinder(0.135, 0.135, 0.008, 22)
      .rotateZ(Math.PI / 2)
      .translate(-0.074, 0, 0),
    PAINT.chrome,
  );
}

/** The fast one: a raised pointed tail, sharp flanks and a short upswept silencer. */
export function addExciterFrame(sculpt: Sculpt, { main, dark }: BikePaint): void {
  sculpt.add(
    hull(
      [
        [-101, -83, -79, 0.035],
        [-90, -84, -70, 0.082],
        [-72, -80, -60, 0.118],
        [-50, -77, -50, 0.144],
        [-26, -75, -44, 0.154],
        [-6, -69, -43, 0.14],
        [9, -64, -50, 0.098],
      ],
      { power: 3.4, segments: 20 },
    ),
    main,
  );
  sculpt.add(
    hull(
      [
        [-74, -61, -57, 0.098],
        [-54, -58, -45, 0.144],
        [-36, -54, -38, 0.161],
        [-12, -51, -34, 0.163],
        [10, -56, -42, 0.13],
      ],
      { power: 4 },
    ),
    dark,
  );
  // One slanting flash along the flank.
  sculpt.add(
    hull(
      [
        [-88, -78.5, -76.5, 0.092],
        [-66, -73, -67.5, 0.13],
        [-38, -66, -58.5, 0.156],
        [-12, -58, -53.5, 0.16],
      ],
      { power: 5, segments: 14, start: 0.01, end: 0.01 },
    ),
    PAINT.cream,
  );
  // The back seat stands a step higher than the front one.
  sculpt.add(
    hull(
      [
        [-90, -87, -80, 0.06],
        [-80, -90, -78, 0.112],
        [-62, -89, -76, 0.145],
        [-46, -86, -74, 0.158],
        [-34, -81.5, -72, 0.162],
        [-18, -80.5, -70, 0.156],
        [-4, -75, -66, 0.126],
        [8, -70, -62, 0.088],
      ],
      { power: 3, start: 0.03, end: 0.03, segments: 20 },
    ),
    PAINT.ink,
  );
  for (const s of SIDES)
    sculpt.add(
      tube([P(-58, -77, s * 0.165), P(-78, -84, s * 0.15), P(-94, -87.5, s * 0.085)], 0.017, {
        segments: 8,
      }),
      PAINT.steel,
    );
  addShield(sculpt, { main, dark });
  addExciterEngine(sculpt, dark);

  // A thin undertray, so the tail hangs free over the wheel.
  sculpt.add(
    hull(
      [
        [-95, -76, -73, 0.055],
        [-82, -72, -64, 0.085],
        [-66, -62, -53, 0.09],
        [-56, -56, -49, 0.085],
      ],
      { power: 3, segments: 14 },
    ),
    PAINT.ink,
  );
  const [hinge, tip] = [P(-88, -70), P(-93.6, -44)];
  const length = hinge.distanceTo(tip);
  sculpt.add(
    between(roundedBox(0.1, length, 0.028, 0.013, 1).translate(0, length / 2, 0), hinge, tip),
    PAINT.ink,
  );
  for (const s of SIDES) {
    // Two slanted lamps make the tail look like a raised eyebrow.
    sculpt.add(
      place(roundedBox(0.105, 0.04, 0.075, 0.017, 2), {
        at: P(-97, -78, s * 0.052),
        turn: [0, s * -0.35, s * 0.32],
      }),
      PAINT.tailLight,
      { glow: 0.9 },
    );
    sculpt.add(
      tube([P(-88, -64, s * 0.03), P(-89, -64, s * 0.15)], 0.01, { segments: 6 }),
      PAINT.ink,
    );
    sculpt.add(
      place(ellipsoid(0.044, 0.02, 0.032, 12, 8), { at: P(-89.5, -64, s * 0.18) }),
      PAINT.amber,
      { glow: 0.25 },
    );
  }
  addPlate(sculpt);
}

function addShield(sculpt: Sculpt, { main, dark }: BikePaint): void {
  const shield = smoothStations(
    [
      [31, -101, 4, 0.1],
      [41, -90, 6, 0.2],
      [44, -74, 7, 0.246],
      [38, -58, 7.5, 0.226],
      [27, -44, 7, 0.18],
      [13, -33, 5.5, 0.15],
      [2, -28, 4.5, 0.125],
    ].map(([x, y, depth, width]) => ({ x: x!, y: y!, depth: depth!, width: width! })),
    4,
  );
  const rings = shield.map((s, i) => {
    const a = shield[Math.max(0, i - 1)]!;
    const b = shield[Math.min(shield.length - 1, i + 1)]!;
    const along = P(b.x, b.y).sub(P(a.x, a.y)).normalize();
    const points = ring(P(s.x, s.y), X_AXIS, vec(0, -along.z, along.y), s.width, s.depth * U, {
      power: 3.4,
      segments: 26,
    });
    // A keel down the middle: sharper than the round shield of the everyday bike.
    for (const p of points) p.z += 0.17 * (Math.abs(p.x) / 0.246) ** 1.3;
    return points;
  });
  sculpt.add(loft(domed(rings, 0.025, 0.02, 3)), main);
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
  // Belly fairing below the engine.
  sculpt.add(
    hull(
      [
        [-10, -27, -16.5, 0.085],
        [8, -30, -14.5, 0.13],
        [24, -38, -20, 0.145],
        [35, -50, -33, 0.11],
      ],
      { power: 3.6, segments: 16 },
    ),
    dark,
  );
}

function addExciterEngine(sculpt: Sculpt, dark: string): void {
  sculpt.add(place(roundedBox(0.235, 0.26, 0.46, 0.07), { at: P(-6, -30) }), PAINT.steel);
  for (const s of SIDES) {
    const turn = [0, 0, (-s * Math.PI) / 2] as const;
    sculpt.add(
      place(
        lathe(
          [
            [0, 0.108],
            [0.024, 0.106],
            [0.036, 0.09],
          ],
          { end: 0.004, segments: 20, steps: 2 },
        ),
        { at: P(-14, -30, s * 0.112), turn },
      ),
      dark,
    );
    sculpt.add(
      place(roundedBox(0.17, 0.042, 0.075, 0.018), { at: P(5, -20.5, s * 0.235) }),
      PAINT.ink,
    );
    sculpt.add(
      place(roundedBox(0.13, 0.036, 0.06, 0.016), { at: P(-34, -25, s * 0.2) }),
      PAINT.ink,
    );
    // Square swing arm.
    const [a, b] = [P(-16, -29, s * 0.115), P(-51, -27, s * 0.125)];
    const reach = a.distanceTo(b);
    sculpt.add(
      between(roundedBox(0.034, reach, 0.062, 0.012, 1).translate(0, reach / 2, 0), a, b),
      PAINT.chrome,
    );
  }
  // A single shock absorber in the middle.
  const [a, b] = [P(-26, -32), P(-20, -50)];
  sculpt.add(rod(a, b, 0.03, 10), PAINT.saffron);
  sculpt.add(
    tube(
      [
        P(28, -30, 0.05),
        P(25, -18, 0.13),
        P(8, -13.6, 0.18),
        P(-12, -16, 0.222),
        P(-28, -23, 0.256),
      ],
      0.029,
      { segments: 9, steps: 20 },
    ),
    PAINT.steel,
  );
  sculpt.add(
    tube(
      [P(-22, -20.5, 0.248), P(-32, -25.4, 0.262), P(-54, -36, 0.276), P(-72, -44.6, 0.28)],
      [0.034, 0.068, 0.078, 0.066],
      { segments: 14, steps: 10, cap: 0.018 },
    ),
    PAINT.ink,
  );
  sculpt.add(
    tube([P(-69, -43.2, 0.28), P(-77, -47, 0.281)], 0.05, { segments: 12, steps: 2, cap: 0.008 }),
    PAINT.chrome,
  );
}

/** Two narrow headlights under a pointed cowl. */
export function addExciterSteering(sculpt: Sculpt, { main }: BikePaint): void {
  for (const s of SIDES) {
    sculpt.add(rod(P(34, -96, s * 0.092), P(48, -48, s * 0.092), 0.03), PAINT.saffron);
    sculpt.add(rod(P(46, -55, s * 0.092), P(54, -27, s * 0.092), 0.04), PAINT.ink);
    sculpt.add(
      place(ellipsoid(0.042, 0.045, 0.045, 12, 8), { at: P(54, -27, s * 0.092) }),
      PAINT.steel,
    );
  }
  const steps = divide(20, 9);
  const guard = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const angle = mix(176, 38, t) * DEG;
    const out = vec(0, Math.sin(angle), -Math.cos(angle));
    return ring(
      FRONT_AXLE.clone().addScaledVector(out, 0.396),
      X_AXIS,
      out,
      0.108 * (1 - 0.6 * t ** 3),
      0.05,
      { power: 3, segments: 14, below: 0.022 },
    );
  });
  sculpt.add(loft(domed(guard, 0.03, 0.03, 3)), main);
  addBars(sculpt);
  sculpt.add(
    hull(
      [
        [26, -110, -88, 0.09],
        [36, -111, -83, 0.162],
        [46, -104, -80, 0.17],
        [55, -95, -80, 0.125],
        [61, -88, -81, 0.055],
      ],
      { power: 3, segments: 22 },
    ),
    main,
  );
  // Little dark windscreen.
  sculpt.add(
    hull(
      [
        [30, -117, -108, 0.075],
        [39, -113, -105, 0.105],
        [48, -104, -99, 0.08],
      ],
      { power: 3, segments: 14 },
    ),
    PAINT.ink,
  );
  for (const s of SIDES)
    sculpt.add(
      place(ellipsoid(0.08, 0.036, 0.055, 18, 10), {
        at: P(56.5, -89.5, s * 0.088),
        turn: [0, s * -0.6, s * 0.36],
      }),
      PAINT.headlight,
      { glow: 1 },
    );
  sculpt.add(place(ellipsoid(0.03, 0.014, 0.03, 12, 8), { at: P(60, -83.5) }), PAINT.cream, {
    glow: 0.5,
  });
}
