import { GROUND_SIZE, SCENE_THINGS } from '@phuot/shared';
import type { ScenePerson, SceneThing } from '@phuot/shared';
import { Color } from 'three';
import type { BufferGeometry } from 'three';
import { seeded } from '../look/seeded';
import { clamp, mix } from '../look/shapes';
import type { HeightGrid } from './roadside-scene-ground';
import {
  blend,
  bumps,
  FIELD,
  finish,
  leftM,
  paints,
  rightM,
  shuffled,
  surface,
  vertex,
} from './roadside-wide-ground';
import type { Plant } from './roadside-wide-ground';

/**
 * Rice on a hillside. The hill is cut along its contour lines, so every tread is exactly level and
 * every step upright; heights that are only sampled and joined up make a slope of it again.
 */

/** Corner of a piece: its place, the hill there, how far inside the rice, and its share of the width. */
type Corner = readonly [x: number, z: number, hillM: number, riceM: number, across: number];
type Piece = readonly Corner[];
const [Z, HILL, RICE, ACROSS] = [1, 2, 3, 4] as const;
type Line = readonly [from: Corner, to: Corner];

const COLUMNS = 34;
const ROWS = 15;
/** Slicing this many takes about a millisecond, and the ride goes on in between. */
const TRIANGLES_PER_STEP = 120;
/** Metres that a field climbs from its front to its far end, or between any two of its corners. */
const STEEP_FROM_M = { climb: 4.2, range: 9 };
const [STEP_MIN_M, STEP_MAX_M] = [0.95, 1.35];
/** Grass at the edge of a tread keeps the water in, and the rice away from the edge. */
const LIP_M = 0.6;
const GRASS_M = 0.34;
/** Above the drawn ground, whose triangles bulge a little between the points that were read. */
const COVER_M = 0.1;
const SHEAF_GAP_M = 1.9;
/** Half the width of the foot of a plant. */
const ROOM_M = 0.22;

const between = (a: Corner, b: Corner, t: number): Corner => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
  mix(a[3], b[3], t),
  mix(a[4], b[4], t),
];

/** The part of a convex piece on one side of a line. */
function cut(piece: Piece, by: 2 | 3, at: number, above: boolean): Corner[] {
  const kept: Corner[] = [];
  for (const [i, a] of piece.entries()) {
    const b = piece[(i + 1) % piece.length]!;
    const [da, db] = above ? [a[by] - at, b[by] - at] : [at - a[by], at - b[by]];
    if (da >= 0) kept.push(a);
    if (da * db < 0) {
      const corner = [...between(a, b, da / (da - db))] as [number, number, number, number, number];
      // Exactly, so that the side along the line is found again.
      corner[by] = at;
      kept.push(corner);
    }
  }
  return kept.length > 2 ? kept : [];
}
/** The side of a piece that lies along such a line; looking along it, the piece is on the left. */
function sideAt(piece: Piece, by: 1 | 2 | 3 | 4, at: number): Line | undefined {
  for (const [i, a] of piece.entries()) {
    const b = piece[(i + 1) % piece.length]!;
    if (a[by] === at && b[by] === at && Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-4) return [a, b];
  }
  return undefined;
}

/** The line across a piece on which something has this value. */
function lineAt(piece: Piece, by: 2 | 3, at: number): Line | undefined {
  const ends: Corner[] = [];
  for (const [i, a] of piece.entries()) {
    const b = piece[(i + 1) % piece.length]!;
    if (a[by] < at !== b[by] < at) ends.push(between(a, b, (at - a[by]) / (b[by] - a[by])));
  }
  return ends.length === 2 ? [ends[0]!, ends[1]!] : undefined;
}

/**
 * Where the rice still stands: to the right of this line, seen by somebody who looks at the road.
 * On a hill the lowest treads are cut first, so there is somebody at work ahead of riders from
 * either side, and not behind a wall of rice.
 */
const edgeM = (z: number): number => 25 - 1.05 * z + 1.3 * Math.sin(z * 0.45);

export class RiceTerraces {
  /** Height of one step. */
  readonly stepM: number;
  private readonly riceM: number;
  private readonly lowM: number;
  private readonly rangeM: number;
  /** Share of a step that its grassy edge takes. */
  private readonly lip: number;
  private readonly grid: HeightGrid;
  private readonly corners: readonly (readonly Corner[])[];

  /** The terraces of a field on a hillside; gentle ground needs none. */
  static on(grid: HeightGrid): RiceTerraces | undefined {
    const terraces = new RiceTerraces(grid);
    const [near, far] = [terraces.corners[0]!, terraces.corners[ROWS]!];
    const climbM =
      far.reduce((sum, corner, i) => sum + corner[HILL] - near[i]![HILL], 0) / far.length;
    const isSteep = climbM > STEEP_FROM_M.climb || terraces.rangeM > STEEP_FROM_M.range;
    return isSteep ? terraces : undefined;
  }

  private constructor(grid: HeightGrid) {
    this.grid = grid;
    this.corners = Array.from({ length: ROWS + 1 }, (_, j) => {
      const z = mix(FIELD.fromM, FIELD.toM, j / ROWS);
      const [left, right] = [leftM(z), rightM(z)];
      return Array.from({ length: COLUMNS + 1 }, (__, i): Corner => {
        const x = mix(left, right, i / COLUMNS);
        const riceM = Math.min(
          x - edgeM(z),
          z - FIELD.fromM - 0.5,
          FIELD.toM - 0.5 - z,
          right - 0.5 - x,
        );
        return [x, z, grid.topAt(x, z, 0.8) + COVER_M, riceM, i / COLUMNS];
      });
    });
    const heights = this.corners.flat().map((corner) => corner[HILL]);
    this.lowM = Math.min(...heights) - 0.01;
    this.rangeM = Math.max(...heights) - this.lowM;
    this.stepM = clamp(this.rangeM / 7, STEP_MIN_M, STEP_MAX_M);
    // The treads of a steep hill are narrow, and tall rice would hide the step behind it.
    this.riceM = mix(0.74, 0.64, (this.stepM - STEP_MIN_M) / (STEP_MAX_M - STEP_MIN_M));
    this.lip = clamp((LIP_M * this.rangeM) / GROUND_SIZE.field.deepM / this.stepM, 0.08, 0.22);
  }

  private *triangles(): Generator<Piece> {
    const { corners } = this;
    for (let j = 0; j < ROWS; j++)
      for (let i = 0; i < COLUMNS; i++) {
        const [a, b] = [corners[j]![i]!, corners[j]![i + 1]!];
        const [c, d] = [corners[j + 1]![i]!, corners[j + 1]![i + 1]!];
        yield [a, c, b];
        yield [b, c, d];
      }
  }
  private readonly levelOf = (hillM: number): number =>
    Math.floor((hillM - this.lowM) / this.stepM);
  private readonly treadOf = (level: number): number => this.lowM + (level + 1) * this.stepM;

  /** Height of the hill between the same corners that are drawn. */
  private hillM(x: number, z: number): number {
    const v = clamp((z - FIELD.fromM) / (FIELD.toM - FIELD.fromM)) * ROWS;
    const j = Math.min(ROWS - 1, Math.floor(v));
    const t = v - j;
    const [near, far] = [this.corners[j]!, this.corners[j + 1]!];
    const xAt = (i: number) => mix(near[i]![0], far[i]![0], t);
    let i = Math.floor(clamp((x - xAt(0)) / (xAt(COLUMNS) - xAt(0))) * COLUMNS);
    i = Math.min(COLUMNS - 1, i);
    const [a, b, c, d] = [near[i]!, near[i + 1]!, far[i]!, far[i + 1]!];
    const s = clamp((x - xAt(i)) / (b[0] - a[0]));
    return s + t <= 1
      ? a[HILL] + s * (b[HILL] - a[HILL]) + t * (c[HILL] - a[HILL])
      : d[HILL] +
          clamp((xAt(i + 1) - x) / (d[0] - c[0])) * (c[HILL] - d[HILL]) +
          (1 - t) * (b[HILL] - d[HILL]);
  }
  private readonly levelAt = (x: number, z: number): number => this.levelOf(this.hillM(x, z));
  /** Where people and things stand. */
  readonly treadM = (x: number, z: number): number => this.treadOf(this.levelAt(x, z));

  /**
   * Treads, steps and the body of the rice. Each has corners of its own, so no colour runs over
   * from one to the next. Built little by little.
   */
  *ground(): Generator<undefined, BufferGeometry> {
    const s = surface();
    const [straw, pale, soil, foot] = paints('#dcb967', '#ecd191', '#b98f55', '#a47c48');
    const [grass, fresh, earth, dark] = paints('#8fae4e', '#a5bf5c', '#9a6c42', '#80573a');
    const [gold, light, ripe, stalk] = paints('#f0bd3e', '#ffd75e', '#d2952c', '#a9852f');
    const { stepM, lip } = this;
    const face = (piece: Piece, heightM: number, paint: (corner: Corner) => Color, loose = 0) => {
      const [first, ...rest] = piece.map((corner) =>
        vertex(s, corner[0], heightM, corner[1], paint(corner), loose),
      );
      for (let i = 0; i < rest.length - 1; i++) s.index.push(first!, rest[i]!, rest[i + 1]!);
    };
    const wall = (
      [a, b]: Line,
      topM: number,
      bottomM: readonly [number, number],
      top: Color,
      bottom: Color,
      loose = 0,
    ) => {
      const [high, low] = [top.clone(), bottom.clone()];
      const p = vertex(s, a[0], bottomM[0], a[1], low);
      const q = vertex(s, b[0], bottomM[1], b[1], low);
      const u = vertex(s, a[0], topM, a[1], high, loose);
      const v = vertex(s, b[0], topM, b[1], high, loose);
      s.index.push(p, q, v, p, v, u);
    };
    /** Grass hangs over the edge, dark earth shows below it. */
    const step = (line: Line, topM: number, bottomM: readonly [number, number]) => {
      const tone = bumps(line[0][0] * 1.9 + topM * 3, line[0][1] * 2.3);
      const seamM = topM - GRASS_M * (0.75 + 0.5 * tone);
      wall(line, topM, [seamM, seamM], fresh!, grass!);
      const own = blend(earth!, dark!, tone).clone();
      wall(line, seamM, [Math.min(seamM, bottomM[0]), Math.min(seamM, bottomM[1])], own, own);
    };
    let done = 0;
    for (const triangle of this.triangles()) {
      if (++done % TRIANGLES_PER_STEP === 0) yield;
      const hills = triangle.map((corner) => corner[HILL]);
      const last = this.levelOf(Math.max(...hills));
      for (let level = this.levelOf(Math.min(...hills)); level <= last; level++) {
        const [from, topM] = [this.lowM + level * stepM, this.treadOf(level)];
        const band = cut(cut(triangle, HILL, from, true), HILL, from + stepM, false);
        if (!band.length) continue;
        const share = (corner: Corner) => (corner[HILL] - from) / stepM;
        const riser = sideAt(band, HILL, from);
        if (riser) step(riser, topM, [topM - stepM, topM - stepM]);
        const deepM = ([x, z]: Corner) => Math.min(topM, this.grid.at(x, z)) - 0.5;
        for (const [by, at] of [
          [Z, FIELD.fromM],
          [Z, FIELD.toM],
          [ACROSS, 0],
          [ACROSS, 1],
        ] as const) {
          const rim = sideAt(band, by, at);
          if (rim) step(rim, topM, [deepM(rim[0]), deepM(rim[1])]);
        }

        const innerM = from + lip * stepM;
        face(cut(band, HILL, innerM, false), topM, ([x, z]) => blend(grass!, fresh!, bumps(x, z)));
        const tread = cut(band, HILL, innerM, true);
        face(cut(tread, RICE, 0, false), topM, (corner) =>
          blend(straw!, pale!, bumps(corner[0] * 1.4, corner[1] * 1.2))
            .lerp(soil!, 0.35 * bumps(corner[0] * 0.7 + 5, corner[1]))
            .lerp(foot!, 0.8 * share(corner) ** 3),
        );
        const rice = cut(tread, RICE, 0, true);
        const riceTopM = topM + this.riceM;
        face(
          rice,
          riceTopM,
          (corner) =>
            blend(light!, gold!, bumps(corner[0] * 0.8 + 9, corner[1] * 0.9)).lerp(
              ripe!,
              share(corner),
            ),
          0.05,
        );
        for (const [by, at] of [
          [HILL, innerM],
          [RICE, 0],
        ] as const) {
          const front = sideAt(rice, by, at);
          if (front) wall(front, riceTopM, [topM, topM], gold!, stalk!, 0.05);
        }
      }
    }
    return finish(s);
  }

  /** Lines along every tread, at the given shares of its depth. */
  private rows(shares: readonly number[], isWanted: (corner: Corner) => boolean): Line[] {
    const found: Line[] = [];
    for (const triangle of this.triangles()) {
      const hills = triangle.map((corner) => corner[HILL]);
      const last = this.levelOf(Math.max(...hills));
      for (let level = this.levelOf(Math.min(...hills)); level <= last; level++)
        for (const share of shares) {
          const line = lineAt(triangle, HILL, this.lowM + (level + share) * this.stepM);
          if (line && isWanted(between(...line, 0.5))) found.push(line);
        }
    }
    return found;
  }

  /** Shoulder to shoulder along the front of every tread, where riders see them, and some behind. */
  ricePlants(count: number): Plant[] {
    const random = seeded(21);
    // The edge of the rice runs up the hill, over the steps as well.
    const isRooted = ({ x, z }: { x: number; z: number }) =>
      [-1, 1].every(
        (side) =>
          this.levelAt(x + side * ROOM_M, z) === this.levelAt(x, z + side * ROOM_M) &&
          this.levelAt(x, z + side * ROOM_M) === this.levelAt(x, z),
      );
    const tints = ['#ffd75e', '#f3c044', '#ffe07a', '#e2a833'];
    const inRice = (corner: Corner) => corner[RICE] > 0.15;
    const fronts = this.rows([this.lip * 1.12], inRice);
    for (const piece of this.triangles()) {
      const line = lineAt(piece, RICE, 0.06);
      // Nobody looks at the far end or at the outer side.
      if (line && line[0][Z] < FIELD.toM - 1 && line[0][ACROSS] < 0.98) fronts.push(line);
    }
    const plants = [
      ...along(fronts, count * 0.84, random).filter(isRooted),
      ...along(this.rows([0.45, 0.72], inRice), count * 0.16, random),
    ].map(({ x, z }) => ({
      x,
      y: this.treadM(x, z) - 0.02,
      z,
      turnRad: random() * Math.PI * 2,
      size: 1.3 + 0.4 * random(),
      // Wide rather than tall: what towers over the edge of a tread hides the step behind it.
      tall: (this.riceM + 0.27) / 1.44,
      tint: tints[Math.floor(random() * tints.length)]!,
    }));
    return shuffled(plants, random);
  }

  stubblePlants(count: number): Plant[] {
    const random = seeded(33);
    const isCut = (corner: Corner) => corner[RICE] < -0.4;
    const lines = this.rows([this.lip + 0.12, 0.52, 0.78], isCut);
    const plants = along(lines, count, random).map(({ x, z, turnRad }) => ({
      x,
      y: this.treadM(x, z) - 0.02,
      z,
      turnRad,
      size: 1 + 0.35 * random(),
      tint: random() < 0.5 ? '#e6c779' : '#cfa95a',
    }));
    return shuffled(plants, random);
  }

  sheafPlants(count: number, isFree: (x: number, z: number) => boolean): Plant[] {
    const random = seeded(8);
    const rows = this.rows([0.5], (corner) => corner[RICE] < -2.2 && corner[ACROSS] > 0.03);
    const kept: Plant[] = [];
    for (const { x, z } of shuffled(along(rows, count * 3, random), random)) {
      if (kept.length >= count) break;
      if (!isFree(x, z) || kept.some((p) => Math.hypot(p.x - x, p.z - z) < SHEAF_GAP_M)) continue;
      kept.push({
        x,
        y: this.treadM(x, z) - 0.04,
        z,
        turnRad: random() * 6.3,
        size: 0.78 + 0.18 * random(),
        tint: '#f0c04a',
      });
    }
    return kept;
  }

  /** Whether a whole footprint around a place is on one tread. */
  private isLevel(
    x: number,
    z: number,
    foot: readonly Spot[],
    level = this.levelAt(x, z),
  ): boolean {
    return (
      this.levelAt(x, z) === level &&
      foot.every(([dx, dz]) => {
        const [atX, atZ] = [x + dx, z + dz];
        const isInside =
          atZ > FIELD.fromM + 0.1 &&
          atZ < FIELD.toM - 0.3 &&
          atX > leftM(atZ) + 0.3 &&
          atX < rightM(atZ) - 0.3;
        return isInside && this.levelAt(atX, atZ) === level;
      })
    );
  }

  /**
   * The people and things of a scene, each moved to the nearest place where it stands on one tread
   * as a whole: reapers along the edge of the rice, those who thresh together with their mat.
   */
  arrange(
    things: readonly SceneThing[],
    people: readonly ScenePerson[],
  ): { things: SceneThing[]; people: ScenePerson[] } {
    const settled: SceneThing[] = [];
    for (const thing of things) {
      const foot = footprintOf(thing);
      const isApart = (x: number, z: number) =>
        settled.every((other, i) => {
          const before = things[i]!;
          const wantedM = Math.hypot(before.rightM - thing.rightM, before.outM - thing.outM);
          const needM = reachOf(before) + reachOf(thing);
          return Math.hypot(other.rightM - x, other.outM - z) >= Math.min(wantedM, needM) - 0.01;
        });
      let offset: Spot | undefined;
      // On the steepest treads a corner of the largest mat may stick into the slope behind it.
      for (let share = 1; !offset && share > 0.5; share -= 0.15) {
        const inner = foot.map(([right, out]): Spot => [right * share, out * share]);
        offset = OFFSETS.find(([right, out]) => {
          const [x, z] = [thing.rightM + right, thing.outM + out];
          return this.isLevel(x, z, BASE) && this.isLevel(x, z, inner) && isApart(x, z);
        });
      }
      const [dx, dz] = offset ?? NOWHERE;
      settled.push({ ...thing, rightM: thing.rightM + dx, outM: thing.outM + dz });
    }
    const at = things.findIndex(({ kind }) => kind === 'thresh-mat');
    const [mat, before] = [settled[at], things[at]];
    return {
      things: settled,
      people: people.map((person) => {
        const { does, outM, walkTo, ...rest } = person;
        if (does === 'harvest') {
          const z = ALONG_EDGE.map((dz) => outM + dz).find((to) =>
            this.isLevel(edgeM(to) - REAPER_M, to, FEET),
          );
          return { ...person, rightM: edgeM(z ?? outM) - REAPER_M, outM: z ?? outM };
        }
        if (!mat || !before || (does !== 'thresh' && !walkTo)) return this.standing(person);
        const moved = {
          ...rest,
          does,
          rightM: person.rightM + mat.rightM - before.rightM,
          outM: outM + mat.outM - before.outM,
        };
        const level = this.levelAt(mat.rightM, mat.outM);
        const from = this.standing(moved, level);
        if (!walkTo) return from;
        const to = OFFSETS.map(([dx, dz]) => ({
          rightM: walkTo.rightM + mat.rightM - before.rightM + dx,
          outM: walkTo.outM + mat.outM - before.outM + dz,
        })).find((end) =>
          [0.2, 0.4, 0.6, 0.8, 1].every((t) =>
            this.isLevel(mix(from.rightM, end.rightM, t), mix(from.outM, end.outM, t), FEET, level),
          ),
        );
        return to ? { ...from, walkTo: to } : from;
      }),
    };
  }
  private standing(person: ScenePerson, level?: number): ScenePerson {
    const { rightM, outM } = person;
    const [dx, dz] =
      OFFSETS.find(([right, out]) => this.isLevel(rightM + right, outM + out, FEET, level)) ??
      NOWHERE;
    return { ...person, rightM: rightM + dx, outM: outM + dz };
  }
}

type Spot = readonly [dx: number, dz: number];
const NOWHERE: Spot = [0, 0];
/** Somebody who works needs a little more room than two feet. */
const FEET: readonly Spot[] = [-0.3, 0.3].flatMap((dx) => [-0.3, 0.3].map((dz): Spot => [dx, dz]));
/** However large a thing is, this much of its middle always lies on one tread. */
const BASE: readonly Spot[] = [-0.42, 0, 0.42].flatMap((dx) =>
  [-0.42, 0, 0.42].map((dz): Spot => [dx, dz]),
);
/** From the edge of the rice to somebody with a sickle. */
const REAPER_M = 0.8;
const ALONG_EDGE = Array.from({ length: 31 }, (_, i) => Math.ceil(i / 2) * (i % 2 ? 0.2 : -0.2));
/** Up or down the hill rather than along it, nearest first. */
const OFFSETS: readonly Spot[] = Array.from({ length: 33 }, (_, i) => (i - 16) * 0.2)
  .flatMap((dz) => Array.from({ length: 21 }, (_, i): Spot => [(i - 10) * 0.5, dz]))
  .sort((a, b) => costOf(a) - costOf(b));
function costOf([dx, dz]: Spot): number {
  return Math.abs(dz) + 0.9 * Math.abs(dx);
}
const reachOf = ({ kind }: SceneThing): number => {
  const { rightM, roadM } = SCENE_THINGS[kind];
  return Math.hypot(rightM, roadM);
};
/** Outline of a thing on the ground, turned as it stands there. */
function footprintOf({ kind, turnDeg = 0 }: SceneThing): Spot[] {
  const { rightM, roadM } = SCENE_THINGS[kind];
  const turn = (turnDeg * Math.PI) / 180;
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  // Whatever is as wide as it is deep is round.
  const corner = rightM === roadM ? Math.SQRT1_2 : 1;
  return [-1, 0, 1].flatMap((right) =>
    [-1, 0, 1].map((deep): Spot => {
      const share = right && deep ? corner : 1;
      const [x, z] = [right * rightM * share, deep * roadM * share];
      return [x * cos - z * sin, x * sin + z * cos];
    }),
  );
}

/** Places at equal distances along a set of lines, about as many as asked for. */
function along(lines: readonly Line[], count: number, random: () => number) {
  const lengths = lines.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]));
  const spacingM = lengths.reduce((sum, length) => sum + length, 0) / count;
  const places: { x: number; z: number; turnRad: number }[] = [];
  let nextM = spacingM * random();
  for (const [i, [a, b]] of lines.entries()) {
    for (; nextM < lengths[i]!; nextM += spacingM) {
      const [x, z] = between(a, b, nextM / lengths[i]!);
      places.push({ x, z, turnRad: -Math.atan2(b[1] - a[1], b[0] - a[0]) });
    }
    nextM -= lengths[i]!;
  }
  return places;
}
