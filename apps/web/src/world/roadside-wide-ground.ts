import { cutEdgeM, GROUND_SIZE } from '@phuot/shared';
import type { SeasonId } from '@phuot/shared';
import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { seeded } from '../look/seeded';
import { clamp, lathe, mix, Sculpt, smooth } from '../look/shapes';
import type { HeightGrid } from './roadside-scene-ground';
import { SWAY } from './roadside-scene-parts';

/**
 * The ground of the wide scenes: trodden earth under a market, rice on terraces and a meadow in
 * flower. x runs along the road and z away from it, heights are relative to the road.
 */

/** Slow bumps between 0 and 1 without any seams, for the edges and colours of large areas. */
export const bumps = (x: number, z: number): number =>
  0.5 +
  0.25 * Math.sin(x * 0.31 + 1.7 * Math.sin(z * 0.17)) +
  0.25 * Math.sin(z * 0.43 + 1.3 * Math.sin(x * 0.23));

export interface Surface {
  position: number[];
  color: number[];
  loose: number[];
  index: number[];
}
export const surface = (): Surface => ({ position: [], color: [], loose: [], index: [] });
const colour = new Color();
export function vertex(
  s: Surface,
  x: number,
  y: number,
  z: number,
  paint: Color,
  loose = 0,
): number {
  s.position.push(x, y, z);
  s.color.push(paint.r, paint.g, paint.b);
  s.loose.push(loose);
  return s.loose.length - 1;
}
/** Two triangles between four corners in a row, seen from above or from the given side. */
function quad(s: Surface, a: number, b: number, c: number, d: number): void {
  s.index.push(a, c, b, b, c, d);
}
export function finish(s: Surface): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(s.position, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(s.color, 3));
  geometry.setAttribute('glow', new Float32BufferAttribute(new Float32Array(s.loose.length), 1));
  geometry.setAttribute(
    'cloth',
    new Float32BufferAttribute(
      s.loose.flatMap((loose) => [loose ? SWAY.flutter : 0, loose]),
      2,
    ),
  );
  geometry.setIndex(s.index);
  geometry.computeVertexNormals();
  return geometry;
}
export const paints = (...hex: string[]): Color[] => hex.map((value) => new Color(value));
export const blend = (from: Color, to: Color, t: number): Color =>
  colour.copy(from).lerp(to, clamp(t));

/** Above the drawn ground, whose triangles bulge a little between the points that were read. */
const LAID_M = 0.06;
export const laidM = (grid: HeightGrid, x: number, z: number): number =>
  grid.topAt(x, z, 0.7) + LAID_M;

/** How deep the edge of such a layer lies below the rest of it. */
const diveM = (inside: number): number => 0.45 * (1 - smooth(0, 0.12, inside));

/**
 * Something spread over the ground whose ragged edge dives into it. inside is 1 in the middle and
 * 0 at the edge.
 */
function patch(
  grid: HeightGrid,
  [fromX, toX, fromZ, toZ]: readonly [number, number, number, number],
  cellM: number,
  inside: (x: number, z: number) => number,
  paint: (x: number, z: number, inside: number) => Color,
): BufferGeometry {
  const s = surface();
  const columns = Math.ceil((toX - fromX) / cellM);
  const rows = Math.ceil((toZ - fromZ) / cellM);
  const at = new Map<number, number>();
  const vertexAt = (i: number, j: number): number => {
    const key = j * (columns + 1) + i;
    let found = at.get(key);
    if (found === undefined) {
      const [x, z] = [mix(fromX, toX, i / columns), mix(fromZ, toZ, j / rows)];
      const within = inside(x, z);
      const y = laidM(grid, x, z) - diveM(within);
      found = vertex(s, x, y, z, paint(x, z, within));
      at.set(key, found);
    }
    return found;
  };
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const corners = [
        [i, j],
        [i + 1, j],
        [i, j + 1],
        [i + 1, j + 1],
      ] as const;
      if (
        corners.every(
          ([a, b]) => inside(mix(fromX, toX, a / columns), mix(fromZ, toZ, b / rows)) <= 0,
        )
      )
        continue;
      const [a, b, c, d] = corners.map(([p, q]) => vertexAt(p, q)) as [
        number,
        number,
        number,
        number,
      ];
      quad(s, a, b, c, d);
    }
  return finish(s);
}

/** Yellow earth trodden by the whole valley, lighter in the lanes and dotted with petals. */
export function createMarketGround(grid: HeightGrid): BufferGeometry {
  const { alongM, deepM } = GROUND_SIZE.market;
  const [earth, lane, dark, petal] = paints('#c9a877', '#dcc191', '#b08d5f', '#e9a3ab');
  const inside = (x: number, z: number) =>
    Math.min((alongM / 2 + 0.6 - Math.abs(x)) / 6, (z + 0.9) / 3, (deepM + 0.6 - z) / 5, 1) -
    0.16 * bumps(x * 2.4, z * 2.4);
  const random = seeded(5);
  return patch(grid, [-alongM / 2 - 1, alongM / 2 + 1, -1, deepM + 1], 1.35, inside, (x, z) => {
    const lanes = Math.max(
      1 - Math.abs(z - 8.6) / 2.2,
      1 - Math.abs(z - 15.7) / 2.2,
      Math.abs(x) < 9 && z > 2 && z < 17 ? 0.8 : 0,
    );
    const base = blend(earth!, lane!, lanes).lerp(dark!, 0.4 * bumps(x * 1.7, z * 1.9) ** 2);
    return random() < 0.07 ? base.lerp(petal!, 0.6) : base;
  });
}

/** Colours of a meadow: its petals, its green, and how much of the ground the flowers cover. */
interface MeadowLook {
  petals: readonly string[];
  ground: readonly [string, string];
}
const BUCKWHEAT: MeadowLook = {
  petals: ['#e58fb6', '#f6e3ea', '#d16f9f', '#f0aac8'],
  ground: ['#d78fae', '#b77a94'],
};
const MUSTARD: MeadowLook = {
  petals: ['#ffd92e', '#ffe768', '#f5c21f', '#fff0a0'],
  ground: ['#dfcd45', '#a9b84c'],
};
const wild = (...petals: string[]): MeadowLook => ({ petals, ground: ['#a9c866', '#86ad57'] });
const MEADOWS: Partial<Record<SeasonId, MeadowLook>> = {
  'tam-giac-mach': BUCKWHEAT,
  'hoa-cai': MUSTARD,
  'hoa-dao': wild('#ffd23f', '#ff9ec2', '#fff6e3', '#ffd23f', '#c79bea'),
  'lua-chin': wild('#ffb52e', '#fff1d0', '#ff7a4e', '#ffd95c'),
};
const SUMMER = wild('#ffffff', '#ffd23f', '#ff8fb4', '#b79bf0', '#ffd23f');
const meadowLook = (seasonId: SeasonId): MeadowLook => MEADOWS[seasonId] ?? SUMMER;

/** 1 in the middle of the meadow, 0 along its wavy edge. */
function inMeadow(x: number, z: number): number {
  const { alongM, deepM } = GROUND_SIZE.meadow;
  const [u, v] = [x / (alongM / 2), (z - deepM / 2) / (deepM / 2)];
  return (
    1 - (Math.abs(u) ** 2.6 + Math.abs(v) ** 2.6) ** (1 / 2.6) - 0.14 * bumps(x * 1.3, z * 2.1)
  );
}
/** Where a child stands: on the layer of flowers, or on the bare hill beyond its edge. */
export const meadowFloorM = (grid: HeightGrid, x: number, z: number): number =>
  Math.max(grid.at(x, z) + 0.02, laidM(grid, x, z) - diveM(inMeadow(x, z)));
/** The trodden path from the road; it ends among the children. */
const PATH_END_M = 8;
const pathAt = (z: number): number => 2.2 * Math.sin((z - PATH_END_M) * 0.09);
const onPath = (x: number, z: number): boolean =>
  z < PATH_END_M + 0.6 && Math.abs(x - pathAt(z)) < 0.95;

export function createMeadowGround(
  grid: HeightGrid,
  seasonId: SeasonId,
  roadsideM: number,
): BufferGeometry[] {
  const { alongM, deepM } = GROUND_SIZE.meadow;
  const { ground } = meadowLook(seasonId);
  // The outermost flowers stand in the grass of the hill, which has about this colour.
  const [bright, deep, grass] = paints(...ground, '#93a964');
  const meadow = patch(grid, [-alongM / 2, alongM / 2, 0, deepM], 1.6, inMeadow, (x, z, inside) =>
    blend(grass!, deep!, smooth(0.04, 0.22, inside)).lerp(
      bright!,
      smooth(0.12, 0.45, inside) * (0.45 + 0.55 * bumps(x, z)),
    ),
  );
  const s = surface();
  const [sand, edge] = paints('#d3b986', '#b3a167');
  const steps = Math.ceil((PATH_END_M - roadsideM) / 1.1);
  for (let i = 0; i <= steps; i++) {
    const z = mix(roadsideM, PATH_END_M, i / steps);
    const half = 0.52 * (i === steps ? 0.3 : 1) * (0.85 + 0.3 * bumps(z * 3, 4));
    const x = pathAt(z);
    for (const across of [-1, 0, 1]) {
      const at = x + across * half;
      const lift = across ? 0.01 : 0.05;
      vertex(s, at, laidM(grid, at, z) + lift, z, across ? edge! : sand!);
      if (i && across < 1) {
        const a = (i - 1) * 3 + across + 1;
        quad(s, a, a + 1, a + 3, a + 4);
      }
    }
  }
  // Rows run away from the road here, so the last quads of a row wait for its last vertex.
  return [meadow, finish(s)];
}

export const FIELD = {
  halfM: GROUND_SIZE.field.alongM / 2 - 0.8,
  fromM: 0.5,
  toM: GROUND_SIZE.field.deepM - 0.8,
};
const RICE_M = 0.8;
/** Paths between the paddies run along the road at this distance from each other. */
const PADDY_M = 7.3;

/**
 * Rice needs level water, so the slope is cut into steps that follow it. Never below the drawn
 * ground, which cannot be dug away.
 */
export function terraceHeight(grid: HeightGrid): (x: number, z: number) => number {
  let [low, high] = [Infinity, -Infinity];
  for (let x = -FIELD.halfM; x <= FIELD.halfM; x += 4)
    for (let z = FIELD.fromM; z <= FIELD.toM; z += 4) {
      const y = grid.at(x, z);
      [low, high] = [Math.min(low, y), Math.max(high, y)];
    }
  const stepM = clamp((high - low) / 7, 0.45, 1.1);
  return (x, z) => {
    const top = grid.topAt(x, z, 1.2) + 0.05;
    return Math.max(top, Math.ceil((grid.at(x, z) + 0.1 - low) / stepM) * stepM + low);
  };
}

const wavyM = (at: number): number => 0.7 * Math.sin(at * 0.35) + 0.4 * Math.sin(at * 0.83 + 2);
export const leftM = (z: number): number => -FIELD.halfM + 1.1 + wavyM(z);
export const rightM = (z: number): number => FIELD.halfM - 1.1 + wavyM(z + 40);

interface FieldRow {
  z: number;
  /** On the green path between two paddies. */
  bund: boolean;
}
const FIELD_ROWS: readonly FieldRow[] = (() => {
  const rows: FieldRow[] = [];
  for (let from = FIELD.fromM; from < FIELD.toM - 1; from += PADDY_M) {
    const to = Math.min(FIELD.toM, from + PADDY_M);
    const inner = Math.ceil((to - from - 0.7) / 1.1);
    for (let i = 0; i <= inner; i++)
      rows.push({ z: from + 0.35 + ((to - from - 0.7) * i) / inner, bund: false });
    if (to < FIELD.toM) rows.push({ z: to, bund: true });
  }
  return rows;
})();

/** Rows of equal length between two lines that need not be straight. */
function carpet(
  s: Surface,
  rows: readonly FieldRow[],
  columns: number,
  fromX: (z: number) => number,
  toX: (z: number) => number,
  put: (x: number, row: FieldRow, i: number) => number,
): number[][] {
  const lines = rows.map((row) =>
    Array.from({ length: columns + 1 }, (_, i) =>
      put(mix(fromX(row.z), toX(row.z), i / columns), row, i),
    ),
  );
  for (let j = 0; j < lines.length - 1; j++)
    for (let i = 0; i < columns; i++)
      quad(s, lines[j]![i]!, lines[j]![i + 1]!, lines[j + 1]![i]!, lines[j + 1]![i + 1]!);
  return lines;
}

/** Stubble on the left, standing rice on the right, and the wall of stalks between them. */
export function createFieldGround(
  grid: HeightGrid,
  terraceM: (x: number, z: number) => number,
): BufferGeometry {
  const s = surface();
  const [straw, pale, soil, bund, bank] = paints(
    '#d9b668',
    '#e8cd8a',
    '#b98f55',
    '#93ad57',
    '#8b8a4a',
  );
  const [gold, light, ripe, shade, stalk] = paints(
    '#ecb83a',
    '#ffd75e',
    '#dc9d2c',
    '#b3822d',
    '#9c9443',
  );
  /** How suddenly the ground steps down towards the road. */
  const stepAt = (x: number, z: number) =>
    smooth(0.12, 0.4, Math.abs(terraceM(x, z + 0.55) - terraceM(x, z - 0.55)));
  const cut = carpet(s, FIELD_ROWS, 30, leftM, cutEdgeM, (x, row, i) => {
    const { z } = row;
    const base = row.bund
      ? blend(bund!, straw!, 0.1)
      : blend(i % 2 ? pale! : straw!, soil!, 0.5 * bumps(x * 1.4, z * 1.2));
    return vertex(s, x, terraceM(x, z) + (row.bund ? 0.16 : 0), z, base.lerp(bank!, stepAt(x, z)));
  });
  const top = carpet(s, FIELD_ROWS, 32, cutEdgeM, rightM, (x, row, i) => {
    const { z } = row;
    const wave = 0.07 * Math.sin(x * 1.9 + z * 0.8) + 0.05 * Math.sin(z * 2.3 - x * 0.6);
    const y = terraceM(x, z) + (row.bund ? 0.3 : RICE_M + wave);
    const tone = bumps(x * 0.8 + 9, z * 0.9);
    const base = row.bund
      ? blend(bund!, ripe!, 0.35)
      : tone > 0.5
        ? blend(gold!, light!, (tone - 0.5) * 2)
        : blend(gold!, ripe!, (0.5 - tone) * 1.6);
    const loose = row.bund || i === 0 ? 0 : 0.07;
    return vertex(s, x, y, z, base.lerp(shade!, 0.75 * stepAt(x, z)), loose);
  });

  /** From the given vertices straight down, dark at the foot like stalks seen from the side. */
  const wall = (line: readonly number[], foot: (x: number, z: number) => number, paint: Color) => {
    const [rim, base] = [[] as number[], [] as number[]];
    for (const at of line) {
      const [x, y, z] = s.position.slice(at * 3, at * 3 + 3) as [number, number, number];
      const own = new Color().fromArray(s.color, at * 3);
      rim.push(vertex(s, x, y, z, own.multiplyScalar(0.93)));
      base.push(vertex(s, x, Math.min(y, foot(x, z)), z, paint));
    }
    for (let i = 0; i < line.length - 1; i++) quad(s, base[i]!, base[i + 1]!, rim[i]!, rim[i + 1]!);
  };
  const column = (lines: number[][], i: number) => lines.map((line) => line[i]!);
  const inEarth = (x: number, z: number) => grid.at(x, z) - 0.5;
  wall([...column(top, 0)].reverse(), (x, z) => terraceM(x, z) - 0.05, stalk!);
  wall(top[0]!, inEarth, stalk!);
  wall(column(top, 32), inEarth, stalk!);
  wall([...top.at(-1)!].reverse(), inEarth, stalk!);
  wall(cut[0]!, inEarth, bank!);
  wall([...column(cut, 0)].reverse(), inEarth, bank!);
  wall([...cut.at(-1)!].reverse(), inEarth, bank!);
  return finish(s);
}

/** One plant of many: where it stands, how it is turned and how large it is. */
export interface Plant {
  x: number;
  y: number;
  z: number;
  turnRad: number;
  size: number;
  /** Height as a share of what its size would give. */
  tall?: number;
  tint: string;
}

/**
 * Whole plants along the edges, where the golden sheet alone would look like a slab, and ears
 * above the rest of it.
 */
export function ricePlants(terraceM: (x: number, z: number) => number, count: number): Plant[] {
  const random = seeded(21);
  const tints = ['#ffd75e', '#f3c044', '#ffe07a', '#e2a833'];
  const paddies = FIELD_ROWS.filter(({ bund }) => !bund);
  return Array.from({ length: count }, (_, i) => {
    const row = paddies[Math.floor(random() ** 1.5 * paddies.length)]!;
    // A fifth each for the cut edge and the front, a tenth for the far end; the rest fills up.
    const edge = i % 10 < 2 ? 'cut' : i % 10 < 4 ? 'front' : i % 10 < 5 ? 'end' : undefined;
    const outside = (random() - 0.6) * 0.3;
    const z = edge === 'front' ? FIELD.fromM + 0.35 + outside : row.z + (random() - 0.5) * 0.9;
    const [from, to] = [cutEdgeM(z), rightM(z)];
    const x =
      edge === 'cut'
        ? from + outside
        : edge === 'end'
          ? to - outside
          : mix(from + 0.15, to - 0.2, random());
    return {
      x,
      y: terraceM(x, z) + (edge ? -0.02 : RICE_M - 0.42),
      z,
      turnRad: random() * Math.PI * 2,
      size: 0.85 + 0.4 * random(),
      tint: tints[Math.floor(random() * tints.length)]!,
    };
  });
}
/** Straight rows of stubble, as the sickle leaves them. */
export function stubblePlants(terraceM: (x: number, z: number) => number, count: number): Plant[] {
  const random = seeded(33);
  const plants: Plant[] = [];
  for (const { z, bund } of FIELD_ROWS) {
    if (bund) continue;
    for (let x = leftM(z) + 0.8; x < cutEdgeM(z) - 0.6; x += 1.25)
      plants.push({
        x: x + (random() - 0.5) * 0.15,
        y: terraceM(x, z) - 0.02,
        z: z + (random() - 0.5) * 0.08,
        turnRad: 0,
        size: 0.85 + 0.35 * random(),
        tint: random() < 0.5 ? '#e6c779' : '#cfa95a',
      });
  }
  return shuffled(plants, random).slice(0, count);
}
/** Sheaves set up in rows behind the harvesters, wherever nobody works. */
export function sheafPlants(
  terraceM: (x: number, z: number) => number,
  isFree: (x: number, z: number) => boolean,
): Plant[] {
  const random = seeded(8);
  const plants: Plant[] = [];
  for (let row = 0; row < 6; row++)
    for (let i = 0; i < 17; i++) {
      const z = 3.4 + row * 5.6 + (random() - 0.5) * 0.25;
      const x = cutEdgeM(z) - 4.6 - i * 2.2 + (random() - 0.5) * 0.3;
      if (x < leftM(z) + 1.5 || !isFree(x, z)) continue;
      plants.push({
        x,
        y: terraceM(x, z) - 0.04,
        z,
        turnRad: random() * 6.3,
        size: 0.74 + 0.18 * random(),
        tint: '#f0c04a',
      });
    }
  return plants;
}
/** Flowers all over the meadow, in clouds of one colour; any part of the list is spread evenly. */
export function meadowPlants(grid: HeightGrid, seasonId: SeasonId, count: number): Plant[] {
  const random = seeded(77);
  const { petals } = meadowLook(seasonId);
  const { alongM, deepM } = GROUND_SIZE.meadow;
  const plants: Plant[] = [];
  while (plants.length < count) {
    const [x, z] = [(random() - 0.5) * alongM, random() * deepM];
    const inside = inMeadow(x, z);
    if (inside < 0.015 || onPath(x, z)) continue;
    const cloud = bumps(x * 0.9 + 3, z * 1.3) * petals.length * 0.999;
    const own = random() < 0.62 ? Math.floor(cloud) : Math.floor(random() * petals.length);
    plants.push({
      x,
      y: laidM(grid, x, z) - 0.05,
      z,
      turnRad: random() * Math.PI * 2,
      size: (0.8 + 0.55 * random()) * mix(0.7, 1, smooth(0, 0.2, inside)),
      tint: petals[own]!,
    });
  }
  return plants;
}
export function shuffled<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const k = Math.floor(random() * (i + 1));
    [items[i], items[k]] = [items[k]!, items[i]!];
  }
  return items;
}

/** Thin shapes for the plant material: `accent` marks what takes the colour of the instance. */
class Blades {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly accent: number[] = [];

  triangle(
    points: readonly (readonly [number, number, number])[],
    paint: string,
    accent = 0,
  ): void {
    colour.set(paint);
    for (const [x, y, z] of points) {
      this.position.push(x, y, z);
      // Lit like the round tuft they belong to.
      const length = Math.hypot(x, 0.9, z);
      this.normal.push(x / length, 0.9 / length, z / length);
      this.color.push(colour.r, colour.g, colour.b);
      this.accent.push(accent);
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    const vertices = this.accent.length;
    for (const [name, values, size] of [
      ['position', this.position, 3],
      ['normal', this.normal, 3],
      ['color', this.color, 3],
      ['accent', this.accent, 1],
      ['glow', new Array<number>(vertices).fill(0), 1],
    ] as const)
      geometry.setAttribute(name, new Float32BufferAttribute(values, size));
    return geometry;
  }
}

/** Six ears that bow outwards under their weight. */
export function createRiceEars(): BufferGeometry {
  const b = new Blades();
  for (let i = 0; i < 6; i++) {
    const turn = i * 1.05 + (i % 2) * 0.3;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const at = (out: number, y: number, across: number): readonly [number, number, number] => [
      cos * out - sin * across,
      y,
      sin * out + cos * across,
    ];
    const tall = 0.86 + (i % 3) * 0.1;
    b.triangle([at(0.02, 0, -0.03), at(0.02, 0, 0.03), at(0.13, tall, 0)], '#b9b04e');
    b.triangle(
      [at(0.1, tall - 0.06, 0), at(0.24, tall + 0.03, -0.07), at(0.24, tall + 0.03, 0.07)],
      '#ffffff',
      1,
    );
    b.triangle(
      [at(0.24, tall + 0.03, -0.07), at(0.24, tall + 0.03, 0.07), at(0.4, tall - 0.16, 0)],
      '#ffffff',
      1,
    );
  }
  return b.build();
}
/** Three short tufts in a row. */
export function createStubble(): BufferGeometry {
  const b = new Blades();
  for (const [x, tall] of [
    [-0.42, 0.24],
    [0, 0.3],
    [0.42, 0.26],
  ] as const)
    for (let i = 0; i < 3; i++) {
      const turn = i * 2.1 + x;
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      b.triangle(
        [
          [x - sin * 0.05, 0, cos * 0.05],
          [x + sin * 0.05, 0, -cos * 0.05],
          [x + cos * 0.09, tall, sin * 0.09],
        ],
        '#ffffff',
        1,
      );
    }
  return b.build();
}
/** A clump of flowers: small domes on green stems, wide enough to close the gaps between clumps. */
export function createFlowerClump(): BufferGeometry {
  const b = new Blades();
  for (let i = 0; i < 4; i++) {
    const turn = i * 1.57 + 0.4;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    b.triangle(
      [
        [-sin * 0.12, 0, cos * 0.12],
        [sin * 0.12, 0, -cos * 0.12],
        [cos * 0.42, 0.44, sin * 0.42],
      ],
      i % 2 ? '#7fae4f' : '#699a45',
    );
  }
  for (let i = 0; i < 6; i++) {
    const turn = i * 2.4;
    const out = 0.16 + 0.11 * Math.sqrt(i) * 1.35;
    const [x, z] = [Math.cos(turn) * out, Math.sin(turn) * out];
    const [y, r] = [0.52 + ((i * 0.37) % 0.24), 0.15 + ((i * 0.31) % 0.06)];
    for (let k = 0; k < 4; k++) {
      const [p, q] = [turn + k * 1.571, turn + (k + 1) * 1.571];
      b.triangle(
        [
          [x + Math.cos(p) * r, y, z + Math.sin(p) * r],
          [x, y + r * 0.62, z],
          [x + Math.cos(q) * r, y, z + Math.sin(q) * r],
        ],
        '#ffffff',
        1,
      );
    }
  }
  return b.build();
}
export function createSheaf(): BufferGeometry {
  const s = new Sculpt();
  s.add(
    lathe(
      [
        [-0.1, 0.27],
        [0.42, 0.13],
        [0.8, 0.3],
        [1.05, 0.34],
        [1.24, 0.06],
      ],
      { steps: 1, segments: 8 },
    ),
    (_x, y) => (y > 0.7 ? '#f3c348' : '#d3b45e'),
  );
  s.add(
    lathe(
      [
        [0.36, 0.15],
        [0.48, 0.15],
      ],
      { steps: 1, segments: 7 },
    ),
    '#b5532f',
  );
  return s.build();
}
