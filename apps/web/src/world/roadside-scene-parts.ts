import type { SceneThing } from '@phuot/shared';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute } from 'three';
import { PAINT } from '../look/paint';
import { cylinder, ellipsoid, lathe, mix, place, tube, vec } from '../look/shapes';
import type { Paint, Sculpt, Triple } from '../look/shapes';
import { VILLAGE } from '../look/village';
import { CANE_DARK } from '../people/body';
import { shell } from './crowd-people';

/** Pieces that the things of the roadside scenes share. */

/** What the wind does to a vertex, see roadside-scene-material.ts; every kite from 2 on has its own rhythm. */
export const SWAY = { flutter: 1, kite: 2 } as const;

export const SINK_M = 0.35;
export const CANE = '#d9a35c';

export const BAMBOO = '#c9b56a';
export const EMBER = '#ff7a2e';
export const CLAY = '#b0603f';
export const LEAF = '#6fa35a';
export const GOLD = '#f0c04a';
export const GOLD_DARK = '#d79a34';
export const IRON = '#3a3f56';

export type Random = () => number;
export type Builder = (
  s: Sculpt,
  thing: SceneThing,
  random: Random,
  groundM: (x: number, z: number) => number,
) => void;

export const box = (w: number, h: number, d: number, at: Triple, turn?: Triple): BufferGeometry =>
  place(new BoxGeometry(w, h, d), turn ? { at, turn } : { at });
export const ball = (a: number, b: number, c: number, at: Triple, turn?: Triple): BufferGeometry =>
  place(ellipsoid(a, b, c, 7, 4), turn ? { at, turn } : { at });
/** Upright stick from below the ground. */
export const post = (
  x: number,
  z: number,
  topM: number,
  radiusM = 0.05,
  lean = 0,
): BufferGeometry =>
  tube([vec(x, -SINK_M, z), vec(x + lean, topM, z)], radiusM, {
    segments: 5,
    steps: 2,
    capSteps: 1,
  });

/** Cloth hanging in the wind, both faces; the first column or row is held fast. */
export function cloth(
  s: Sculpt,
  columns: number,
  rows: number,
  at: (u: number, v: number) => Triple,
  paint: Paint,
  loose: (u: number, v: number) => number,
  kind: number = SWAY.flutter,
): void {
  const position: number[] = [];
  const along: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= columns; i++) {
      position.push(...at(i / columns, j / rows));
      along.push(loose(i / columns, j / rows));
    }
  const width = columns + 1;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const a = j * width + i;
      index.push(a, a + width, a + 1, a + 1, a + width, a + width + 1);
    }
  for (const back of [false, true]) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
    geometry.setIndex(back ? index.map((_, i) => index[i - (i % 3) + (2 - (i % 3))]!) : index);
    geometry.computeVertexNormals();
    s.add(geometry, paint, { cloth: { kind, along } });
  }
}

export function kettle(s: Sculpt, y: number, paint: string, size = 1): void {
  const put = (geometry: BufferGeometry) => geometry.scale(size, size, size).translate(0, y, 0);
  s.add(
    put(
      lathe(
        [
          [0, 0.2],
          [0.1, 0.24],
          [0.22, 0.19],
          [0.29, 0.08],
        ],
        { steps: 1, segments: 10 },
      ),
    ),
    paint,
  );
  s.add(put(ball(0.035, 0.035, 0.035, [0, 0.31, 0])), PAINT.cream);
  s.add(
    put(
      tube([vec(0.2, 0.1, 0), vec(0.32, 0.18, 0), vec(0.37, 0.28, 0)], 0.03, {
        segments: 5,
        steps: 3,
        capSteps: 1,
      }),
    ),
    paint,
  );
  s.add(
    put(
      tube([vec(-0.17, 0.2, 0), vec(-0.1, 0.44, 0), vec(0.1, 0.44, 0), vec(0.17, 0.2, 0)], 0.018, {
        segments: 4,
        steps: 6,
        capSteps: 1,
      }),
    ),
    CANE_DARK,
  );
}
/** Clay hearth with a fire inside; the mouth looks at the road. */
export function hearth(s: Sculpt, radiusM: number, topM: number): void {
  s.add(
    lathe(
      [
        [-SINK_M, radiusM],
        [0, radiusM * 1.05],
        [topM * 0.7, radiusM],
        [topM, radiusM * 0.86],
      ],
      { steps: 1, segments: 11 },
    ),
    (_x, y) => (y > topM * 0.9 ? '#c9774f' : CLAY),
  );
  s.add(ball(radiusM * 0.45, topM * 0.3, 0.06, [0, topM * 0.36, -radiusM]), '#4a2a24');
  s.add(ball(radiusM * 0.33, topM * 0.18, 0.06, [0, topM * 0.28, -radiusM - 0.02]), EMBER, {
    glow: 1.6,
  });
}

export function blossom(s: Sculpt, at: Triple, size: number, paint: string): void {
  s.add(place(ellipsoid(1, 0.82, 1, 6, 4), { at, scale: size }), paint);
}

export function bowls(s: Sculpt, x: number, y: number, z: number, count: number): void {
  for (let i = 0; i < count; i++)
    s.add(
      shell(
        [
          [0, 0.06],
          [0.09, 0.14],
        ],
        8,
      ).translate(x, y + i * 0.05, z),
      i % 2 ? '#cfe3ee' : PAINT.cream,
    );
}

export function lantern(s: Sculpt, x: number, y: number, z: number, size = 1): void {
  s.add(
    lathe(
      [
        [-0.2, 0.07],
        [-0.12, 0.17],
        [0.08, 0.18],
        [0.18, 0.07],
      ],
      { steps: 1, segments: 9 },
    )
      .scale(size, size, size)
      .translate(x, y, z),
    VILLAGE.lantern,
    { glow: 1 },
  );
  s.add(
    cylinder(0.075 * size, 0.075 * size, 0.05 * size, 7).translate(x, y + 0.2 * size, z),
    PAINT.saffron,
  );
  s.add(box(0.05 * size, 0.2 * size, 0.05 * size, [x, y - 0.3 * size, z]), PAINT.saffron);
}

/** A banner beside its pole, flat to riders who come along the road. */
export function flag(
  s: Sculpt,
  at: { x: number; topM: number; widthM: number; lengthM: number; paint: string; trim: string },
): void {
  const { x, topM, widthM, lengthM, paint, trim } = at;
  // Sewn from three pieces, so that the colours meet in a crisp line.
  for (const [from, to, rows, colour] of [
    [0, 0.14, 1, trim],
    [0.14, 0.88, 5, paint],
    [0.88, 1, 1, trim],
  ] as const) {
    const down = (v: number) => mix(from, to, v);
    cloth(
      s,
      2,
      rows,
      (u, v) => [x, topM - down(v) * lengthM - u * 0.12, 0.06 + u * widthM],
      colour,
      (u, v) => u * (0.16 + down(v) * 0.12),
    );
  }
}
