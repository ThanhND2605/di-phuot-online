// Local (x east, y north, metres) -> world (X = x, Y = elevation up, Z = -y).
// Everything drawn of a road: lanes, what is painted on them and the bank down to the ground.

import { routePointAt, routeUpperBound, sampleRouteAt } from './route-sampling.ts';
import type { RoutePointLike } from './route-sampling.ts';

/** Broken centre line: 2 m painted, 4 m open. */
export const CENTRE_DASH_PERIOD_M = 6;

const LIFT_M = 0.15;
/** A concrete edge, then a bank that ends inside the carved ground, 0.45 m below the deck. */
const LIP_M = 0.36;
const BANK_M = 1;
const BANK_DROP_M = 0.56;
/** The surveyed line bends in corners; the drawn one may cut them this much and no more. */
const MAX_SHIFT_M = 0.55;
const MAX_TRIM_M = 11;
/** Bends sharper than this, measured over the window, get a line nobody may cross. */
const SOLID_CURVATURE_PER_M = 1 / 90;
const BEND_WINDOW_M = 40;
const SOLID_REACH_M = 12;

export interface RoadStation {
  x: number;
  y: number;
  elevM: number;
  headingRad: number;
}

export interface RoadCentreline {
  /** The surveyed line with rounded corners; heights stay exactly those the wheels use. */
  at(distM: number): RoadStation;
  /** Distances strictly between both ends where the surface needs a cross-section. */
  bends(fromDistM: number, toDistM: number): number[];
  /** Mean curvature around a distance in 1/m, positive where the road turns right. */
  curvatureAt(distM: number): number;
  /** Whether the whole dash period around this distance has an unbroken centre line. */
  solidAt(distM: number): boolean;
}

export interface RoadSurfaceData {
  anchor: { x: number; y: number; z: number };
  positions: Float32Array;
  normals: Float32Array;
  /** Per vertex: metres along, metres right of the centre, 1 = solid centre line, 1 = painted. */
  marks: Float32Array;
  indices: Uint32Array;
}

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

export function createRoadCentreline(points: readonly RoutePointLike[]): RoadCentreline {
  const last = points.length - 1;
  const lengthM = routePointAt(points, last).distM;
  const edgeHeading = (edge: number) => {
    const a = routePointAt(points, edge);
    const b = routePointAt(points, edge + 1);
    return Math.atan2(b.x - a.x, b.y - a.y);
  };
  // Summing the turns keeps hairpins of more than half a circle measurable.
  const turned = new Float64Array(last);
  for (let edge = 1; edge < last; edge++)
    turned[edge] = turned[edge - 1]! + wrap(edgeHeading(edge) - edgeHeading(edge - 1));
  const edgeAt = (distM: number) =>
    Math.max(0, Math.min(last - 1, routeUpperBound(points, distM) - 1));

  const trimOf = (corner: number) => {
    if (corner <= 0 || corner >= last) return 0;
    const turn = Math.abs(turned[corner]! - turned[corner - 1]!);
    if (turn < 0.02) return 0;
    const at = routePointAt(points, corner).distM;
    const room = Math.min(
      at - routePointAt(points, corner - 1).distM,
      routePointAt(points, corner + 1).distM - at,
    );
    return Math.min(MAX_TRIM_M, room * 0.46, (2 * MAX_SHIFT_M) / Math.sin(turn / 2));
  };

  // Every row of a corner asks for the same curve.
  const curves = new Map<number, { trim: number; from: RoadStation; to: RoadStation }>();
  const curveOf = (corner: number) => {
    let curve = curves.get(corner);
    if (!curve) {
      const trim = trimOf(corner);
      const { distM } = routePointAt(points, corner);
      curve = {
        trim,
        from: sampleRouteAt(points, distM - trim),
        to: sampleRouteAt(points, distM + trim),
      };
      curves.set(corner, curve);
    }
    return curve;
  };

  const at = (distM: number): RoadStation => {
    const { x, y, elevM } = sampleRouteAt(points, distM);
    const edge = edgeAt(distM);
    for (const corner of [edge, edge + 1]) {
      const { trim, from, to } = curveOf(corner);
      const middle = routePointAt(points, corner);
      if (trim === 0 || Math.abs(distM - middle.distM) >= trim) continue;
      const t = (distM - middle.distM + trim) / (2 * trim);
      const mix = (a: number, b: number, c: number) =>
        (1 - t) * (1 - t) * a + 2 * t * (1 - t) * b + t * t * c;
      return {
        x: mix(from.x, middle.x, to.x),
        y: mix(from.y, middle.y, to.y),
        elevM,
        headingRad: Math.atan2(
          (1 - t) * (middle.x - from.x) + t * (to.x - middle.x),
          (1 - t) * (middle.y - from.y) + t * (to.y - middle.y),
        ),
      };
    }
    return { x, y, elevM, headingRad: edgeHeading(edge) };
  };

  const bends = (fromDistM: number, toDistM: number): number[] => {
    const result: number[] = [];
    let previous = fromDistM;
    const add = (distM: number) => {
      // Slivers would only cost triangles.
      if (distM <= previous + 0.05 || distM >= toDistM - 0.05) return;
      result.push(distM);
      previous = distM;
    };
    for (let corner = edgeAt(fromDistM); corner <= last; corner++) {
      const middle = routePointAt(points, corner).distM;
      const { trim } = curveOf(corner);
      if (middle - trim > toDistM) break;
      if (trim === 0) {
        add(middle);
        continue;
      }
      const turn = Math.abs(turned[corner]! - turned[corner - 1]!);
      const steps = turn < 0.2 ? 2 : turn < 0.7 ? 4 : 6;
      for (let i = 0; i <= steps; i++) add(middle - trim + (2 * trim * i) / steps);
    }
    return result;
  };

  const curvatureAt = (distM: number): number => {
    const before = edgeAt(Math.max(0, distM - BEND_WINDOW_M / 2));
    const after = edgeAt(Math.min(lengthM, distM + BEND_WINDOW_M / 2));
    return (turned[after]! - turned[before]!) / BEND_WINDOW_M;
  };

  const solid = new Map<number, boolean>();
  const solidAt = (distM: number): boolean => {
    const period = Math.floor(distM / CENTRE_DASH_PERIOD_M);
    let result = solid.get(period);
    if (result === undefined) {
      const middle = (period + 0.5) * CENTRE_DASH_PERIOD_M;
      result = false;
      for (let offset = -SOLID_REACH_M; offset <= SOLID_REACH_M; offset += CENTRE_DASH_PERIOD_M)
        result ||= Math.abs(curvatureAt(middle + offset)) > SOLID_CURVATURE_PER_M;
      solid.set(period, result);
    }
    return result;
  };

  return { at, bends, curvatureAt, solidAt };
}

type Row = { station: RoadStation; along: number; grade: number };

export class RoadSurfaceBuilder {
  private readonly anchor: RoadSurfaceData['anchor'];
  private readonly halfWidthM: number;
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly marks: number[] = [];
  private readonly indices: number[] = [];

  constructor(anchor: RoadSurfaceData['anchor'], halfWidthM: number) {
    this.anchor = anchor;
    this.halfWidthM = halfWidthM;
  }

  /** Lanes, edges and banks between two distances of one road. */
  road(line: RoadCentreline, fromDistM: number, toDistM: number): void {
    // Whole periods are dropped so that Float32 keeps dashes sharp 160 km down the road.
    const base = Math.floor(fromDistM / CENTRE_DASH_PERIOD_M) * CENTRE_DASH_PERIOD_M;
    let start = fromDistM;
    while (start < toDistM) {
      const solid = line.solidAt(start);
      let end =
        base + (Math.floor((start - base) / CENTRE_DASH_PERIOD_M) + 1) * CENTRE_DASH_PERIOD_M;
      while (end < toDistM && line.solidAt(end) === solid) end += CENTRE_DASH_PERIOD_M;
      end = Math.min(end, toDistM);
      const rows = [start, ...line.bends(start, end), end].map((distM): Row => {
        const ahead = line.at(distM + 1);
        const behind = line.at(distM - 1);
        const run = Math.hypot(ahead.x - behind.x, ahead.y - behind.y);
        return {
          station: line.at(distM),
          along: distM - base,
          grade: run > 0 ? (ahead.elevM - behind.elevM) / run : 0,
        };
      });
      this.ribbon(rows, Number(solid));
      start = end;
    }
  }

  /** Closes a road that simply stops, so that nobody looks under its deck. */
  end(line: RoadCentreline, distM: number, outward: 1 | -1): void {
    const station = line.at(distM);
    const { halfWidthM } = this;
    const forward = {
      x: Math.sin(station.headingRad) * outward,
      z: -Math.cos(station.headingRad) * outward,
    };
    const across = halfWidthM + LIP_M;
    const row = (out: number, drop: number, mark: number, up: number) =>
      [-across, across].map((side) =>
        this.vertex(
          station,
          side,
          drop,
          [forward.x * (1 - up), up, forward.z * (1 - up)],
          [0, mark, 0, 0],
          [forward.x * out, forward.z * out],
        ),
      );
    const deck = row(0, 0, halfWidthM + 0.1, 1);
    const lip = row(LIP_M, 0, halfWidthM + 0.1, 1);
    const brink = row(LIP_M, 0, halfWidthM + LIP_M, 0.6);
    const foot = row(BANK_M, BANK_DROP_M, halfWidthM + BANK_M, 0.6);
    for (const [a, b] of [
      [deck, lip],
      [brink, foot],
    ] as const) {
      this.upward(a[0]!, a[1]!, b[0]!);
      this.upward(a[1]!, b[1]!, b[0]!);
    }
  }

  /** Lanes without paint between the roads that meet in a junction. */
  junction(gates: readonly RoadStation[], triangulate: (outline: Corner[]) => number[]): void {
    const { halfWidthM } = this;
    const outline = gates.flatMap((station, gate) =>
      [-1, 1].map((side): Corner => {
        const reach = side * halfWidthM;
        return {
          gate,
          side,
          x: station.x + Math.cos(station.headingRad) * reach,
          y: station.elevM + LIFT_M,
          z: -station.y + Math.sin(station.headingRad) * reach,
        };
      }),
    );
    const cx = outline.reduce((sum, corner) => sum + corner.x, 0) / outline.length;
    const cz = outline.reduce((sum, corner) => sum + corner.z, 0) / outline.length;
    outline.sort((a, b) => Math.atan2(a.z - cz, a.x - cx) - Math.atan2(b.z - cz, b.x - cx));
    const triangles = triangulate(outline);
    const deck = outline.map(({ gate, side }) =>
      this.vertex(gates[gate]!, side * halfWidthM, 0, [0, 1, 0], [0, 0, 0, 0]),
    );
    for (let i = 0; i < triangles.length; i += 3)
      this.upward(deck[triangles[i]!]!, deck[triangles[i + 1]!]!, deck[triangles[i + 2]!]!);
    for (const [i, a] of outline.entries()) {
      const b = outline[(i + 1) % outline.length]!;
      if (a.gate === b.gate) continue;
      const strip = ({ gate, side }: Corner) => {
        const station = gates[gate]!;
        const right = [Math.cos(station.headingRad), Math.sin(station.headingRad)] as const;
        const bank: [number, number, number] = [right[0] * side * 0.4, 0.6, right[1] * side * 0.4];
        const at = (reach: number, drop: number, normal: [number, number, number]) =>
          this.vertex(station, side * reach, drop, normal, [0, side * reach, 0, 0]);
        return [
          at(halfWidthM + 0.001, 0, [0, 1, 0]),
          at(halfWidthM + LIP_M, 0, [0, 1, 0]),
          at(halfWidthM + LIP_M, 0, bank),
          at(halfWidthM + BANK_M, BANK_DROP_M, bank),
        ] as const;
      };
      const [from, to] = [strip(a), strip(b)];
      // The two sides of a junction may face opposite ways; the paint only needs the distance.
      for (const vertex of [...from, ...to])
        this.marks[vertex * 4 + 1] = Math.abs(this.marks[vertex * 4 + 1]!);
      for (const k of [0, 2] as const) {
        this.upward(from[k], from[k + 1]!, to[k]);
        this.upward(from[k + 1]!, to[k + 1]!, to[k]);
      }
    }
  }

  finish(): RoadSurfaceData {
    return {
      anchor: this.anchor,
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      marks: new Float32Array(this.marks),
      indices: new Uint32Array(this.indices),
    };
  }

  private ribbon(rows: readonly Row[], solid: number): void {
    const { halfWidthM } = this;
    const lip = halfWidthM + LIP_M;
    const foot = halfWidthM + BANK_M;
    // A column on every painted line keeps it from zigzagging along the triangle diagonals.
    const paint = halfWidthM - 0.3;
    const deck = [-lip, -halfWidthM, -paint, 0, paint, halfWidthM, lip];
    const strips = [
      { reach: [-foot, -lip], drop: [BANK_DROP_M, 0], tilt: -1 },
      { reach: deck, drop: deck.map(() => 0), tilt: 0 },
      { reach: [lip, foot], drop: [0, BANK_DROP_M], tilt: 1 },
    ];
    for (const { reach, drop, tilt } of strips) {
      let before: number[] = [];
      for (const { station, along, grade } of rows) {
        const [sin, cos] = [Math.sin(station.headingRad), Math.cos(station.headingRad)];
        const normal: [number, number, number] = [
          -grade * sin + tilt * 0.8 * cos,
          1,
          grade * cos + tilt * 0.8 * sin,
        ];
        const row = reach.map((side, i) =>
          this.vertex(station, side, drop[i]!, normal, [along, side, solid, 1]),
        );
        for (let i = 1; i < before.length; i++)
          this.indices.push(
            before[i - 1]!,
            before[i]!,
            row[i - 1]!,
            before[i]!,
            row[i]!,
            row[i - 1]!,
          );
        before = row;
      }
    }
  }

  private vertex(
    station: RoadStation,
    side: number,
    drop: number,
    normal: [number, number, number],
    marks: [number, number, number, number],
    push: readonly [number, number] = [0, 0],
  ): number {
    this.positions.push(
      station.x + Math.cos(station.headingRad) * side + push[0] - this.anchor.x,
      station.elevM + LIFT_M - drop - this.anchor.y,
      -station.y + Math.sin(station.headingRad) * side + push[1] - this.anchor.z,
    );
    const length = Math.sqrt(normal[0] ** 2 + normal[1] ** 2 + normal[2] ** 2);
    this.normals.push(normal[0] / length, normal[1] / length, normal[2] / length);
    this.marks.push(marks[0], marks[1], marks[2], marks[3]);
    return this.marks.length / 4 - 1;
  }

  /** Adds a triangle whichever way its corners were listed, always facing the sky. */
  private upward(a: number, b: number, c: number): void {
    const p = this.positions;
    const cross =
      (p[b * 3 + 2]! - p[a * 3 + 2]!) * (p[c * 3]! - p[a * 3]!) -
      (p[b * 3]! - p[a * 3]!) * (p[c * 3 + 2]! - p[a * 3 + 2]!);
    this.indices.push(...(cross >= 0 ? [a, b, c] : [a, c, b]));
  }
}

/** A corner of a junction outline, in world axes. */
export interface Corner {
  gate: number;
  side: number;
  x: number;
  y: number;
  z: number;
}
