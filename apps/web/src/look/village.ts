import { BufferGeometry, Float32BufferAttribute } from 'three';
import { mix, tube, vec } from './shapes';
import type { Vector3 } from 'three';

/** Earth walls, slate roofs and stone of the approved drawing, for everything that is built. */
export const VILLAGE = {
  wall: '#E2AE62',
  wallLow: '#C08A48',
  roof: '#4B506B',
  rib: '#5E6482',
  frame: '#6B4630',
  door: '#3E2B26',
  window: '#FFD98A',
  stone: '#A9A7B6',
  stoneLight: '#C3C0CC',
  stoneDark: '#8D8CA0',
  plaster: '#FFF0CF',
  bronze: '#C99A3F',
  lantern: '#E4573D',
  corn: '#FFC53D',
  cornDark: '#F2A93B',
  pine: '#4C8259',
  pineDark: '#3F7350',
  bark: '#7A5B3A',
  bank: '#A8B36C',
  hill: '#86A25C',
  rock: '#8D91AB',
  rockLight: '#A9ADC4',
} as const;
/** Lit windows of the drawing. */
export const WINDOW_GLOW = 0.75;

export interface TileRoof {
  /** Half the length of the ridge and half the depth under the roof, eaves included. */
  halfWidthM: number;
  halfDepthM: number;
  ridgeM: number;
  eaveM: number;
  /** How far the corners sweep up. */
  sweepM?: number;
  columns?: number;
  rows?: number;
  ribs?: number;
}
export interface RoofParts {
  /** Both sides of the two slopes. */
  slopes: BufferGeometry;
  ribs: BufferGeometry;
}

/** Saddle roof with hollow slopes, swept corners and raised rows of tiles; the ridge runs along x. */
export function tileRoof({
  halfWidthM,
  halfDepthM,
  ridgeM,
  eaveM,
  sweepM = 0.2,
  columns = 6,
  rows = 3,
  ribs = 7,
}: TileRoof): RoofParts {
  const drop = ridgeM - eaveM;
  const at = (side: number, u: number, v: number, lift: number): Vector3 =>
    vec(
      (u * 2 - 1) * halfWidthM,
      ridgeM - drop * (1.16 * v - 0.16 * v * v) + sweepM * Math.abs(u * 2 - 1) ** 3 + lift,
      side * v * halfDepthM,
    );
  const slopes: number[] = [];
  const raised: number[] = [];
  const quad = (into: number[], a: Vector3, b: Vector3, c: Vector3, d: Vector3, up: boolean) => {
    for (const p of up ? [a, b, c, b, d, c] : [a, c, b, b, c, d]) into.push(p.x, p.y, p.z);
  };
  for (const side of [-1, 1]) {
    const up = side > 0;
    for (let i = 0; i < columns; i++)
      for (let j = 0; j < rows; j++)
        for (const [lift, facing] of [
          [0.08, up],
          [-0.08, !up],
        ] as const) {
          const p = (di: number, dj: number) => at(side, (i + di) / columns, (j + dj) / rows, lift);
          quad(slopes, p(0, 0), p(0, 1), p(1, 0), p(1, 1), facing);
        }
    // The edge of the eaves closes the gap between the upper and the lower side.
    for (let i = 0; i < columns; i++) {
      const p = (di: number, lift: number) => at(side, (i + di) / columns, 1, lift);
      quad(raised, p(0, 0.08), p(0, -0.1), p(1, 0.08), p(1, -0.1), up);
    }
    for (let i = 0; i < ribs; i++) {
      const u = (i + 0.5) / ribs;
      const w = 0.09 / halfWidthM;
      for (let j = 0; j < 2; j++) {
        const p = (du: number, dj: number, lift: number) =>
          at(side, u + du * w, (j + dj) / 2, lift);
        // A low gable over each row: two narrow faces catch light and shade like round tiles.
        quad(raised, p(-0.5, 0, 0.08), p(-0.5, 1, 0.08), p(0, 0, 0.17), p(0, 1, 0.17), up);
        quad(raised, p(0, 0, 0.17), p(0, 1, 0.17), p(0.5, 0, 0.08), p(0.5, 1, 0.08), up);
      }
    }
  }
  return { slopes: solid(slopes), ribs: solid(raised) };
}

/** Rounded beam along the top, a little higher at both ends. */
export function ridgeBeam(
  { halfWidthM, ridgeM, sweepM = 0.2 }: TileRoof,
  radiusM = 0.16,
  { segments = 5, steps = 6 } = {},
): BufferGeometry {
  const points = Array.from({ length: 5 }, (_, i) => {
    const u = i / 4;
    return vec(
      mix(-halfWidthM, halfWidthM, u),
      ridgeM + 0.1 + sweepM * Math.abs(u * 2 - 1) ** 3,
      0,
    );
  });
  return tube(points, radiusM, { segments, steps });
}

function solid(vertices: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}
