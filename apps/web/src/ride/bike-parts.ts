import { BoxGeometry, Quaternion, Euler } from 'three';
import type { BufferGeometry, Vector3 } from 'three';
import { PAINT } from '../look/paint';
import {
  between,
  cylinder,
  domed,
  ellipsoid,
  lathe,
  loft,
  place,
  ring,
  roundedBox,
  type Sculpt,
  smoothStations,
  tube,
  vec,
  X_AXIS,
  Y_AXIS,
} from '../look/shapes';
import type { RidePoints } from '../people/skeleton';

/** Metres per unit of the opening drawing, whose bike is seen from the right. */
export const U = 1.34 / 104;
/** From the drawing (x forward, y down) to the bike; `side` is metres to the right. */
export const P = (x: number, y: number, side = 0): Vector3 => vec(side, -y * U, -(x - 2) * U);
export const SIDES = [-1, 1] as const;
export const DEG = Math.PI / 180;
export const WHEEL_RADIUS_M = 0.348;

export const FRONT_AXLE = P(54, -27);
export const REAR_AXLE = P(-50, -27);
export const STEERING_HEAD = P(34, -96);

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
export function hull(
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
export const rod = (a: Vector3, b: Vector3, radius: number, sides = 10) => {
  const length = a.distanceTo(b);
  return between(cylinder(radius, radius, length, sides).translate(0, length / 2, 0), a, b);
};

/** Bodywork colour and its shaded partner. */
export interface BikePaint {
  main: string;
  dark: string;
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

export function addPlate(sculpt: Sculpt): void {
  const at = P(-93.9, -45.8);
  // Seen from behind, so its front looks along +Z.
  const onPlate = (geometry: BufferGeometry) => place(geometry, { at, turn: [-0.26, 0, 0] });
  sculpt.add(onPlate(roundedBox(0.292, 0.215, 0.018, 0.009, 2)), PAINT.indigo);
  sculpt.add(onPlate(roundedBox(0.268, 0.191, 0.022, 0.006, 1)), PAINT.paper);
  addText(sculpt, '23', { y: 0.017, height: 0.057, thick: 0.0125, onPlate });
  addText(sculpt, 'PHƯỢT', { y: -0.066, height: 0.054, thick: 0.0115, onPlate });
}

/** Bars, grips, levers, mirrors, signals and dash: every rider holds the same grips. */
export function addBars(sculpt: Sculpt): void {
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
