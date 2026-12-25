import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import haGiang from '../../../content/networks/ha-giang.json' with { type: 'json' };
import { parseRoadNetwork } from '../network/schema.ts';
import { NetworkRender } from './network-render.ts';
import { CENTRE_DASH_PERIOD_M, createRoadCentreline } from './road-surface.ts';
import type { RoadSurfaceData } from './road-surface.ts';
import { sampleRouteAt } from './route-sampling.ts';
import type { RoutePointLike } from './route-sampling.ts';

/** Builds a line from headings (degrees, clockwise from north) and leg lengths. */
function route(legs: readonly (readonly [headingDeg: number, lengthM: number, climbM?: number])[]) {
  const points: RoutePointLike[] = [{ x: 0, y: 0, elevM: 100, distM: 0 }];
  for (const [headingDeg, lengthM, climbM = 0] of legs) {
    const from = points.at(-1)!;
    const heading = (headingDeg * Math.PI) / 180;
    points.push({
      x: from.x + Math.sin(heading) * lengthM,
      y: from.y + Math.cos(heading) * lengthM,
      elevM: from.elevM + climbM,
      distM: from.distM + lengthM,
    });
  }
  return points;
}

const network = parseRoadNetwork(haGiang);
const render = new NetworkRender(network, 3.5);

const vertex = ({ anchor, positions }: RoadSurfaceData, i: number) =>
  [
    anchor.x + positions[i * 3]!,
    anchor.y + positions[i * 3 + 1]!,
    anchor.z + positions[i * 3 + 2]!,
  ] as const;
const distance = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

describe('road centre line', () => {
  it('is the surveyed line on straights and rounds a corner by half a metre at most', () => {
    const points = route([
      [0, 60],
      [40, 60],
    ]);
    const line = createRoadCentreline(points);
    expect(line.at(20)).toMatchObject({ x: 0, y: 20, headingRad: 0 });
    const corner = line.at(60);
    const shift = Math.hypot(corner.x, corner.y - 60);
    expect(shift).toBeGreaterThan(0.3);
    expect(shift).toBeLessThanOrEqual(0.551);
    // Half of the 40 degree turn, in the middle of the bend.
    expect(corner.headingRad).toBeCloseTo((20 * Math.PI) / 180, 5);
  });

  it('never leaves the survey, never breaks its direction and keeps every height', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.tuple(
            fc.integer({ min: -60, max: 60 }),
            fc.integer({ min: 4, max: 50 }),
            fc.integer({ min: -5, max: 5 }),
          ),
          { minLength: 2, maxLength: 12 },
        ),
        (turns) => {
          let heading = 0;
          const points = route(
            turns.map(([turn, length, climb]) => [(heading += turn), length, climb] as const),
          );
          const line = createRoadCentreline(points);
          const end = points.at(-1)!.distM;
          for (let distM = 0; distM <= end; distM += 0.5) {
            const drawn = line.at(distM);
            const ridden = sampleRouteAt(points, distM);
            expect(Math.hypot(drawn.x - ridden.x, drawn.y - ridden.y)).toBeLessThanOrEqual(0.5501);
            expect(drawn.elevM).toBe(ridden.elevM);
          }
          for (const { distM } of points.slice(1, -1)) {
            const before = line.at(distM - 1e-4).headingRad;
            const after = line.at(distM + 1e-4).headingRad;
            // About one degree: nobody can see such a corner, so it is not worth rounding.
            expect(Math.abs(Math.sin(after - before))).toBeLessThan(0.0201);
          }
        },
      ),
    );
  });

  it('forbids overtaking in bends and allows it on straights', () => {
    const points = route([
      [0, 200],
      [30, 25],
      [60, 25],
      [90, 200],
    ]);
    const line = createRoadCentreline(points);
    expect([30, 100, 350, 420].map((distM) => line.solidAt(distM))).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect([200, 212, 225, 250].map((distM) => line.solidAt(distM))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    // A dash is painted whole or not at all.
    for (let distM = 0; distM < 450; distM += CENTRE_DASH_PERIOD_M)
      expect(line.solidAt(distM)).toBe(line.solidAt(distM + CENTRE_DASH_PERIOD_M - 0.01));
  });

  it('keeps counting through a hairpin of more than half a circle', () => {
    const line = createRoadCentreline(
      route([
        [0, 100],
        [70, 8],
        [140, 8],
        [210, 8],
        [280, 100],
      ]),
    );
    expect(line.solidAt(112)).toBe(true);
  });
});

describe('road surface of the real network', () => {
  const surfaces = new Map(render.chunks.map((chunk) => [chunk.key, render.buildSurface(chunk)]));

  it('is finite, seven metres wide and closed by banks below the deck', () => {
    for (const chunk of render.chunks) {
      const surface = surfaces.get(chunk.key)!;
      expect(surface.positions.every(Number.isFinite)).toBe(true);
      expect(surface.normals.every(Number.isFinite)).toBe(true);
      expect(surface.marks.length / 4).toBe(surface.positions.length / 3);
      expect(Math.max(...surface.indices)).toBeLessThan(surface.positions.length / 3);
    }
    const points = network.segments[0]!.points;
    const line = createRoadCentreline(points);
    const chunk = render.chunks[10]!;
    const surface = surfaces.get(chunk.key)!;
    const base = Math.floor(chunk.fromDistM / CENTRE_DASH_PERIOD_M) * CENTRE_DASH_PERIOD_M;
    let lanes = 0;
    for (let i = 0; i < surface.marks.length / 4; i++) {
      const [along, across] = [surface.marks[i * 4]!, surface.marks[i * 4 + 1]!];
      const station = line.at(base + along);
      const [x, y, z] = vertex(surface, i);
      expect(x).toBeCloseTo(station.x + Math.cos(station.headingRad) * across, 1);
      expect(z).toBeCloseTo(-station.y + Math.sin(station.headingRad) * across, 1);
      const drop = station.elevM + 0.15 - y;
      if (Math.abs(across) <= 3.5) {
        lanes++;
        expect(drop).toBeCloseTo(0, 2);
      } else if (Math.abs(across) > 4) expect(drop).toBeGreaterThan(0.45);
    }
    expect(lanes).toBeGreaterThan(50);
  });

  it('continues exactly where the previous chunk stopped', () => {
    const rows = (surface: RoadSurfaceData, first: boolean) => {
      const count = surface.marks.length / 4;
      const edges = Array.from({ length: count }, (_, i) => i).filter(
        (i) => surface.marks[i * 4 + 3] === 1 && Math.abs(surface.marks[i * 4 + 1]!) === 3.5,
      );
      return (first ? edges.slice(0, 2) : edges.slice(-2)).map((i) => vertex(surface, i));
    };
    let seams = 0;
    for (const [i, chunk] of render.chunks.entries()) {
      const next = render.chunks[i + 1];
      if (!next || next.segmentId !== chunk.segmentId) continue;
      const near = network.junctions.some((junction) =>
        junction.attachments.some(
          ({ segmentId, distM }) =>
            segmentId === chunk.segmentId && Math.abs(distM - chunk.toDistM) < 60,
        ),
      );
      if (near) continue;
      const [a, b] = [rows(surfaces.get(chunk.key)!, false), rows(surfaces.get(next.key)!, true)];
      expect(distance(a[0]!, b[0]!)).toBeLessThan(0.02);
      expect(distance(a[1]!, b[1]!)).toBeLessThan(0.02);
      seams++;
    }
    expect(seams).toBeGreaterThan(600);
  });

  it('paints no line in a junction and joins every road that meets there', () => {
    const paved = render.chunks.map((chunk) => surfaces.get(chunk.key)!);
    const corners = paved.flatMap((surface) =>
      Array.from({ length: surface.marks.length / 4 }, (_, i) => i)
        .filter(
          (i) => surface.marks[i * 4 + 3] === 1 && Math.abs(surface.marks[i * 4 + 1]!) === 3.5,
        )
        .map((i) => vertex(surface, i)),
    );
    let joined = 0;
    for (const surface of paved)
      for (let i = 0; i < surface.marks.length / 4; i++) {
        const [along, across, , paint] = surface.marks.subarray(i * 4, i * 4 + 4);
        if (paint !== 0 || across !== 0) continue;
        expect(along).toBe(0);
        const corner = vertex(surface, i);
        expect(Math.min(...corners.map((other) => distance(corner, other)))).toBeLessThan(0.02);
        joined++;
      }
    // Every junction has at least three arms with two corners each.
    expect(joined).toBeGreaterThanOrEqual(network.junctions.length * 4);
  });

  it('faces the sky, apart from the few folds inside the sharpest hairpins', () => {
    let [up, down] = [0, 0];
    for (const { positions: p, indices } of surfaces.values())
      for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [indices[i]! * 3, indices[i + 1]! * 3, indices[i + 2]! * 3];
        const area =
          (p[b + 2]! - p[a + 2]!) * (p[c]! - p[a]!) - (p[b]! - p[a]!) * (p[c + 2]! - p[a + 2]!);
        if (area >= -1e-4) up++;
        else down++;
      }
    expect(down / (up + down)).toBeLessThan(0.01);
  });

  it('closes both ends of a road that stops', () => {
    const points = route([[0, 90]]);
    const lonely = new NetworkRender(
      {
        ...network,
        segments: [
          {
            ...network.segments[0]!,
            lengthM: 90,
            stops: [],
            points: points.map((p) => ({ ...p, lat: 0, lon: 0 })),
          },
        ],
        junctions: [],
      },
      3.5,
    );
    const surface = lonely.buildSurface(lonely.chunks[0]!);
    const north = Array.from({ length: surface.positions.length / 3 }, (_, i) =>
      vertex(surface, i),
    );
    const reach = north.map(([, , z]) => -z);
    expect(Math.max(...reach)).toBeCloseTo(91, 3);
    expect(Math.min(...reach)).toBeCloseTo(-1, 3);
    const foot = north.filter(([, , z]) => -z > 90.9 || -z < -0.9);
    expect(foot).toHaveLength(4);
    for (const [, y] of foot) expect(y).toBeLessThan(100 - 0.3);
  });
});
