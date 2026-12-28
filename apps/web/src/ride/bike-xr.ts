import { BoxGeometry, Shape, Vector2 } from 'three';
import { PAINT } from '../look/paint';
import {
  between,
  cylinder,
  divide,
  ellipsoid,
  lathe,
  place,
  plate,
  roundedBox,
  type Sculpt,
  torus,
  tube,
  vec,
} from '../look/shapes';
import { addBars, addPlate, hull, P, rod, SIDES, U, type BikePaint } from './bike-parts';

/** Knobbly tyres and thin wire spokes for bad roads. */
export function addXrWheel(sculpt: Sculpt): void {
  sculpt.add(
    torus(0.288, 0.05, 10, 28)
      .rotateY(Math.PI / 2)
      .scale(1.3, 1, 1),
    PAINT.tire,
  );
  const knobs = divide(20, 12);
  for (let i = 0; i < knobs; i++)
    for (const s of SIDES)
      sculpt.add(
        place(new BoxGeometry(0.05, 0.026, 0.05).translate(s * 0.03, 0.335, 0), {
          turn: [((i + (s > 0 ? 0.5 : 0)) * Math.PI * 2) / knobs, 0, 0],
        }),
        PAINT.tire,
      );
  sculpt.add(
    torus(0.238, 0.016, 8, 28)
      .rotateY(Math.PI / 2)
      .scale(2.6, 1, 1),
    PAINT.chrome,
  );
  for (let i = 0; i < 7; i++)
    sculpt.add(
      place(cylinder(0.0085, 0.0085, 0.47, 6), {
        turn: [(i * Math.PI) / 7, 0, i % 2 ? 0.05 : -0.05],
      }),
      PAINT.chrome,
    );
  sculpt.add(cylinder(0.05, 0.05, 0.15, 16).rotateZ(Math.PI / 2), PAINT.steel);
  sculpt.add(cylinder(0.026, 0.026, 0.2, 10).rotateZ(Math.PI / 2), PAINT.chrome);
  sculpt.add(
    cylinder(0.12, 0.12, 0.008, 20)
      .rotateZ(Math.PI / 2)
      .translate(-0.068, 0, 0),
    PAINT.chrome,
  );
}

/** The mountain bike of the three: tank between the knees, long flat seat, silencer held high. */
export function addXrFrame(sculpt: Sculpt, { main, dark }: BikePaint): void {
  // Tank with shrouds that reach forward past the steering head.
  sculpt.add(
    hull(
      [
        [-15, -80, -68, 0.085],
        [-6, -87, -65, 0.112],
        [6, -95, -64, 0.132],
        [17, -97, -66, 0.13],
        [26, -92, -72, 0.09],
      ],
      { power: 2.8, segments: 20, start: 0.03, end: 0.03 },
    ),
    main,
  );
  sculpt.add(
    place(cylinder(0.045, 0.045, 0.03, 16), { at: P(11, -98), turn: [0.1, 0, 0] }),
    PAINT.steel,
  );
  for (const s of SIDES) {
    const shroud = new Shape(
      (
        [
          [-4, -66],
          [10, -87],
          [38, -90],
          [31, -70],
          [16, -56],
        ] as const
      ).map(([x, y]) => new Vector2((x - 2) * U, -y * U)),
    );
    // The outline is drawn along the bike and then turned to face its side.
    sculpt.add(
      place(plate(shroud, 0.03, 0.01), {
        at: vec(s * 0.128 + (s < 0 ? -0.015 : 0.015), 0, 0),
        turn: [0, Math.PI / 2, 0],
      }),
      dark,
    );
  }
  sculpt.add(
    hull(
      [
        [-92, -83, -79, 0.07],
        [-78, -86, -77, 0.108],
        [-52, -86, -75, 0.132],
        [-24, -81.5, -73, 0.134],
        [-8, -81, -72, 0.112],
        [3, -88, -80, 0.075],
      ],
      { power: 3.4, start: 0.025, end: 0.025, segments: 20 },
    ),
    PAINT.ink,
  );
  // Side covers with a pale number board.
  sculpt.add(
    hull(
      [
        [-80, -78, -71, 0.082],
        [-60, -77, -55, 0.128],
        [-40, -75, -43, 0.156],
        [-22, -73, -46, 0.142],
        [-10, -71, -58, 0.1],
      ],
      { power: 3.4, segments: 18 },
    ),
    main,
  );
  sculpt.add(
    hull(
      [
        [-70, -74, -70.5, 0.112],
        [-50, -72, -64, 0.151],
        [-28, -70, -61, 0.157],
        [-16, -69, -64, 0.134],
      ],
      { power: 5, segments: 14, start: 0.01, end: 0.01 },
    ),
    dark,
  );
  addXrEngine(sculpt);
  // The rear mudguard sweeps up and away from the wheel.
  sculpt.add(
    hull(
      [
        [-98, -82.5, -80, 0.07],
        [-92, -80.5, -75.5, 0.1],
        [-76, -78, -70, 0.105],
        [-62, -76, -66, 0.09],
      ],
      { power: 3.4, segments: 14 },
    ),
    main,
  );
  sculpt.add(place(roundedBox(0.17, 0.07, 0.07, 0.024, 3), { at: P(-94, -74) }), PAINT.tailLight, {
    glow: 0.9,
  });
  const [hinge, tip] = [P(-85, -73), P(-91.4, -45)];
  const length = hinge.distanceTo(tip);
  sculpt.add(
    between(roundedBox(0.12, length, 0.03, 0.014, 1).translate(0, length / 2, 0), hinge, tip),
    PAINT.ink,
  );
  for (const s of SIDES) {
    sculpt.add(
      tube([P(-91, -66, s * 0.04), P(-92, -66, s * 0.15)], 0.01, { segments: 6 }),
      PAINT.ink,
    );
    sculpt.add(
      place(ellipsoid(0.038, 0.028, 0.036, 12, 8), { at: P(-92, -66, s * 0.18) }),
      PAINT.amber,
      { glow: 0.25 },
    );
    sculpt.add(
      tube([P(-58, -79, s * 0.14), P(-80, -84, s * 0.135), P(-95, -86, s * 0.075)], 0.016, {
        segments: 8,
      }),
      PAINT.steel,
    );
  }
  addPlate(sculpt);
}

function addXrEngine(sculpt: Sculpt): void {
  // One tube down in front of the engine carries it all.
  sculpt.add(
    tube([P(33, -90), P(27, -62), P(21, -34), P(8, -20)], 0.03, { segments: 8 }),
    PAINT.indigo,
  );
  sculpt.add(place(roundedBox(0.23, 0.25, 0.42, 0.07), { at: P(-4, -31) }), PAINT.steel);
  const cylinderTurn = [-0.16, 0, 0] as const;
  sculpt.add(
    place(roundedBox(0.15, 0.3, 0.17, 0.03), { at: P(8, -49), turn: cylinderTurn }),
    PAINT.chrome,
  );
  for (let i = 0; i < 5; i++)
    sculpt.add(
      place(roundedBox(0.19, 0.016, 0.21, 0.007, 1), {
        at: P(7.4 + i * 0.5, -43 - i * 3.3),
        turn: cylinderTurn,
      }),
      PAINT.steel,
    );
  sculpt.add(
    hull(
      [
        [-14, -20, -15.5, 0.08],
        [8, -20, -14.5, 0.1],
        [22, -30, -21, 0.095],
        [28, -40, -33, 0.075],
      ],
      { power: 3.4, segments: 14 },
    ),
    PAINT.chrome,
  );
  for (const s of SIDES) {
    const turn = [0, 0, (-s * Math.PI) / 2] as const;
    sculpt.add(
      place(
        lathe(
          [
            [0, 0.1],
            [0.022, 0.1],
            [0.034, 0.084],
          ],
          { end: 0.004, segments: 20, steps: 2 },
        ),
        { at: P(-10, -31, s * 0.11), turn },
      ),
      PAINT.rim,
    );
    sculpt.add(
      place(roundedBox(0.17, 0.042, 0.085, 0.014), { at: P(5, -20.5, s * 0.235) }),
      PAINT.steel,
    );
    sculpt.add(
      place(roundedBox(0.13, 0.036, 0.06, 0.016), { at: P(-34, -25, s * 0.2) }),
      PAINT.ink,
    );
    sculpt.add(rod(P(-16, -30, s * 0.112), P(-50, -27, s * 0.112), 0.026), PAINT.chrome);
    sculpt.add(rod(P(-14, -30, s * 0.075), P(-18, -72, s * 0.075), 0.02), PAINT.indigo);
  }
  const [a, b] = [P(-27, -34), P(-22, -60)];
  sculpt.add(rod(a, b, 0.022, 8), PAINT.steel);
  for (let i = 0; i < 6; i++)
    sculpt.add(
      between(
        torus(0.045, 0.013, 6, 14)
          .rotateX(Math.PI / 2)
          .translate(0, 0.05 + i * 0.044, 0),
        a,
        b,
      ),
      PAINT.red,
    );
  // The silencer rides high on the right, out of the water.
  sculpt.add(
    tube(
      [P(15, -54, 0.03), P(25, -49, 0.1), P(20, -36, 0.155), P(0, -38, 0.166), P(-24, -51, 0.166)],
      0.024,
      { segments: 9, steps: 22 },
    ),
    PAINT.steel,
  );
  sculpt.add(
    tube(
      [P(-20, -49, 0.166), P(-30, -54, 0.172), P(-60, -64, 0.176), P(-86, -71.5, 0.17)],
      [0.03, 0.05, 0.056, 0.048],
      {
        segments: 14,
        steps: 10,
        cap: 0.016,
      },
    ),
    PAINT.chrome,
  );
  sculpt.add(
    tube([P(-34, -55.4, 0.196), P(-52, -61.4, 0.2), P(-68, -66.4, 0.196)], 0.036, {
      segments: 10,
      steps: 6,
      cap: 0.01,
    }),
    PAINT.ink,
  );
}

/** Long fork, beak above the wheel and guards in front of the hands. */
export function addXrSteering(sculpt: Sculpt, { main, dark }: BikePaint): void {
  for (const s of SIDES) {
    sculpt.add(rod(P(32, -104, s * 0.1), P(44, -62, s * 0.1), 0.027), PAINT.chrome);
    sculpt.add(rod(P(42, -68, s * 0.1), P(48.4, -46, s * 0.1), 0.042), PAINT.ink);
    sculpt.add(rod(P(48, -48, s * 0.1), P(54, -27, s * 0.1), 0.034), PAINT.steel);
    sculpt.add(place(ellipsoid(0.04, 0.05, 0.05, 12, 8), { at: P(54, -27, s * 0.1) }), PAINT.steel);
  }
  sculpt.add(
    hull(
      [
        [22, -66, -64, 0.06],
        [36, -72, -68, 0.09],
        [54, -73, -69, 0.095],
        [72, -68.5, -65.5, 0.075],
        [83, -62.5, -61, 0.032],
      ],
      { power: 3, segments: 14 },
    ),
    main,
  );
  addBars(sculpt);
  sculpt.add(
    tube([P(26, -118, 0.2), P(27, -119, 0), P(26, -118, -0.2)], 0.016, { segments: 7 }),
    PAINT.chrome,
  );
  for (const s of SIDES)
    sculpt.add(
      place(roundedBox(0.2, 0.125, 0.045, 0.022, 3), {
        at: P(27, -119, s * 0.41),
        turn: [-0.15, s * -0.16, s * 0.08],
      }),
      dark,
    );
  sculpt.add(
    hull(
      [
        [36, -109, -83, 0.095],
        [43, -110, -80, 0.142],
        [50, -103, -80, 0.13],
        [53, -99, -83, 0.1],
      ],
      { power: 3.2, segments: 20 },
    ),
    main,
  );
  sculpt.add(
    place(ellipsoid(0.098, 0.098, 0.05, 22, 12), { at: P(53, -91.5), turn: [-0.06, 0, 0] }),
    PAINT.headlight,
    { glow: 1 },
  );
  sculpt.add(
    place(torus(0.1, 0.014, 8, 24), { at: P(53.4, -91.5), turn: [-0.06, 0, 0] }),
    PAINT.ink,
  );
}
