import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import type { Vec2 } from '../geo/projection.ts';
import type { MeshData } from '../world/road-ribbon.ts';
import type { WaterPoint } from './schema.ts';
import {
  drapeRiver,
  buildWaterRibbon,
  WATER_STEP_M,
  WATER_MIN_DEPTH_M,
  WATER_MAX_DEPTH_M,
  WATER_SMOOTH_SAMPLES,
  type HeightAt,
} from './drape.ts';

const east: Vec2[] = [
  { x: 0, y: 0 },
  { x: 320, y: 0 },
];
const flat: HeightAt = () => 100;
function singleRun(line: readonly Vec2[], width: number, height: HeightAt): WaterPoint[] {
  const runs = drapeRiver(line, width, height);
  expect(runs).toHaveLength(1);
  return runs[0]!;
}

// All these rivers follow x, so the five physical cross-section locations are known
// independently of the production tangent calculation, even with reversed flow.
function expectFloorClearance(
  points: readonly WaterPoint[],
  width: number,
  height: HeightAt,
): void {
  for (const p of points) {
    const heights = [-width / 2, -width / 4, 0, width / 4, width / 2]
      .map((d) => height({ x: p.x, y: p.y + d }))
      .filter((h): h is number => h !== undefined);
    expect(heights.length).toBeGreaterThan(0);
    expect(p.levelM).toBeGreaterThanOrEqual(Math.min(...heights) + 1.5 - 1e-9);
  }
}

describe('drapeRiver acceptance', () => {
  it('exposes the specified sampling, depth and smoothing constants', () => {
    expect([WATER_STEP_M, WATER_MIN_DEPTH_M, WATER_MAX_DEPTH_M, WATER_SMOOTH_SAMPLES]).toEqual([
      16, 1.5, 20, 4,
    ]);
  });

  it('resamples 100 m into seven equal intervals, including both endpoints and direction', () => {
    const line = [
      { x: 3, y: 7 },
      { x: 103, y: 7 },
    ];
    const points = singleRun(line, 40, flat);
    expect(points).toHaveLength(8);
    points.forEach((p, i) => {
      expect(p.x).toBeCloseTo(3 + (i * 100) / 7, 9);
      expect(p.y).toBe(7);
    });
    expect(points[0]).toEqual({ x: 3, y: 7, levelM: 101.5 });
    expect(points.at(-1)).toEqual({ x: 103, y: 7, levelM: 101.5 });
    const reversed = singleRun([...line].reverse(), 40, flat);
    expect(reversed).toHaveLength(8);
    reversed.forEach((p, i) => {
      expect(p.x).toBeCloseTo(103 - (i * 100) / 7, 9);
      expect(p.y).toBe(7);
      expect(p.levelM).toBe(101.5);
    });
  });

  it('samples by arc distance on an L, rather than cutting across its corner', () => {
    // Total arc length 100 gives stations 0,100/7,...,100; the bend is at 40.
    const points = singleRun(
      [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: 40, y: 60 },
      ],
      20,
      flat,
    );
    expect(points).toHaveLength(8);
    points.forEach((p, i) => {
      const s = (i * 100) / 7;
      expect(p.x).toBeCloseTo(Math.min(s, 40), 9);
      expect(p.y).toBeCloseTo(Math.max(0, s - 40), 9);
      if (i > 0) {
        const prev = points[i - 1]!;
        const previousArc = prev.y === 0 ? prev.x : 40 + prev.y;
        const arc = p.y === 0 ? p.x : 40 + p.y;
        expect(arc - previousArc).toBeCloseTo(100 / 7, 9);
        expect(arc - previousArc).toBeLessThanOrEqual(16);
      }
    });
  });

  it.each<[string, HeightAt, number]>([
    ['flat', () => 100, 101.5],
    ['V valley', ({ y }) => 100 + 0.5 * Math.abs(y), 110],
    ['steep walls capped at 20 m', ({ y }) => 100 + 3 * Math.abs(y), 120],
    ['unequal banks', ({ y }) => 100 + (y >= 0 ? 0.2 * y : Math.abs(y)), 104],
    // The sampled floor is at +10 (101), not the unsampled valley bottom +8 (100).
    ['off-centre valley', ({ y }) => 100 + 0.5 * Math.abs(y - 8), 106],
  ])(
    'matches hand-computed levels and floor clearance on %s in both directions',
    (_label, height, expected) => {
      for (const line of [east, [...east].reverse()]) {
        const points = singleRun(line, 40, height);
        expect(points).toHaveLength(21);
        for (const p of points) expect(Math.abs(p.levelM - expected)).toBeLessThanOrEqual(1e-6);
        expectFloorClearance(points, 40, height);
      }
    },
  );

  it('uses the sampled floor on a transverse slope: b=.5, W=40 gives 291.5', () => {
    const height: HeightAt = ({ y }) => 300 + 0.5 * y;
    const points = singleRun(east, 40, height);
    expect(points).toHaveLength(21);
    // Lower bank and floor are both 290, hence the minimum depth adds only 1.5.
    for (const p of points) expect(p.levelM).toBeCloseTo(291.5, 6);
    expectFloorClearance(points, 40, height);
  });

  it('smooths a 16 m step with a radius of four samples and reclamps to the local floor', () => {
    const height: HeightAt = ({ x }) => (x >= 152 && x < 168 ? 109 : 100);
    const points = singleRun(east, 40, height);
    expect(points).toHaveLength(21);
    expect(points[10]!.x).toBe(160);
    expect(points[10]!.levelM).toBe(110.5);
    // One raised raw value in a nine-sample window contributes 9/9 = 1 m.
    for (const index of [6, 9, 11, 14]) expect(points[index]!.levelM).toBeCloseTo(102.5, 9);
    for (const index of [0, 4, 16, 20]) expect(points[index]!.levelM).toBe(101.5);
    expectFloorClearance(points, 40, height);
  });

  it('splits missing centres into two runs without smoothing across the gap', () => {
    const runs = drapeRiver(
      [
        { x: 0, y: 0 },
        { x: 500, y: 0 },
      ],
      40,
      ({ x }) => (x >= 200 && x < 300 ? undefined : x < 200 ? 100 : 200),
    );
    expect(runs).toHaveLength(2);
    expect(runs.map((run) => run.length)).toEqual([13, 13]);
    for (const p of runs[0]!) {
      expect(p.x).toBeLessThan(200);
      expect(p.levelM).toBe(101.5);
    }
    for (const p of runs[1]!) {
      expect(p.x).toBeGreaterThanOrEqual(300);
      expect(p.levelM).toBe(201.5);
    }
  });

  it('ignores undefined edges and falls back to centre height for banks', () => {
    const points = singleRun(east, 40, ({ y }) => (Math.abs(y) === 20 ? undefined : 100));
    expect(points).toHaveLength(21);
    for (const p of points) expect(p.levelM).toBe(101.5);
  });

  it('requires the centre even when all four off-centre heights are available', () => {
    const runs = drapeRiver(
      [
        { x: 0, y: 0 },
        { x: 500, y: 0 },
      ],
      40,
      ({ x, y }) => (y === 0 && x >= 200 && x < 300 ? undefined : 100),
    );
    expect(runs).toHaveLength(2);
    expect(runs.map((run) => run.length)).toEqual([13, 13]);
    for (const p of runs[0]!) expect(p.x).toBeLessThan(200);
    for (const p of runs[1]!) expect(p.x).toBeGreaterThanOrEqual(300);
  });

  it('drops isolated single-sample runs', () => {
    expect(drapeRiver(east, 40, ({ x }) => (x === 160 ? 100 : undefined))).toEqual([]);
  });

  // Rows are objects: it.each would spread a bare array of points into separate arguments.
  it.each<{ line: Vec2[] }>([
    { line: [] },
    { line: [{ x: 2, y: 3 }] },
    {
      line: [
        { x: 2, y: 3 },
        { x: 2, y: 3 },
        { x: 2, y: 3 },
      ],
    },
  ])('returns no runs for zero-length input %j', ({ line }) => {
    expect(drapeRiver(line, 40, flat)).toEqual([]);
  });

  it('removes consecutive duplicates without changing sampling', () => {
    expect(drapeRiver([east[0]!, east[0]!, east[1]!, east[1]!], 40, flat)).toEqual(
      drapeRiver(east, 40, flat),
    );
  });

  it.each([0, -1, NaN, Infinity])('rejects invalid width %s', (width) => {
    expect(() => drapeRiver(east, width, flat)).toThrow(RangeError);
    expect(() => drapeRiver(east, width, flat)).toThrow(/width/i);
  });

  it('keeps random affine terrain within rectangle height bounds and is deterministic', () => {
    const coordinate = fc.integer({ min: -1000, max: 1000 });
    const line = fc
      .array(fc.record({ x: coordinate, y: coordinate }), { minLength: 2, maxLength: 6 })
      .filter((points) =>
        points.every((p, i) => i === 0 || p.x !== points[i - 1]!.x || p.y !== points[i - 1]!.y),
      );
    const slope = fc.double({ min: -0.5, max: 0.5, noNaN: true });
    fc.assert(
      fc.property(
        line,
        slope,
        slope,
        fc.double({ min: 5, max: 120, noNaN: true }),
        (points, a, b, width) => {
          const height: HeightAt = ({ x, y }) => 300 + a * x + b * y;
          const xs = points.map((p) => p.x),
            ys = points.map((p) => p.y);
          const corners = [Math.min(...xs) - width / 2, Math.max(...xs) + width / 2].flatMap((x) =>
            [Math.min(...ys) - width / 2, Math.max(...ys) + width / 2].map(
              (y) => 300 + a * x + b * y,
            ),
          );
          const runs = drapeRiver(points, width, height);
          expect(runs).toHaveLength(1);
          expect(runs[0]!.length).toBeGreaterThanOrEqual(2);
          for (const p of runs.flat()) {
            expect(Number.isFinite(p.levelM)).toBe(true);
            expect(Number.isFinite(p.x)).toBe(true);
            expect(Number.isFinite(p.y)).toBe(true);
            expect(p.levelM).toBeGreaterThanOrEqual(Math.min(...corners) + 1.5 - 1e-6);
            expect(p.levelM).toBeLessThanOrEqual(Math.max(...corners) + 20 + 1e-6);
          }
          expect(drapeRiver(points, width, height)).toEqual(runs);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('matches the analytic lower-bank level for random transverse slopes', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -0.5, max: 0.5, noNaN: true }),
        fc.double({ min: 5, max: 120, noNaN: true }),
        (b, width) => {
          const points = singleRun(east, width, ({ y }) => 300 + b * y);
          expect(points).toHaveLength(21);
          for (const p of points)
            expect(
              Math.abs(p.levelM - (300 - (Math.abs(b) * width) / 2 + 1.5)),
            ).toBeLessThanOrEqual(1e-6);
        },
      ),
      { numRuns: 100 },
    );
  });
});

function vertex(mesh: MeshData, index: number): [number, number, number] {
  return [
    mesh.positions[index * 3]!,
    mesh.positions[index * 3 + 1]!,
    mesh.positions[index * 3 + 2]!,
  ];
}
function upward(mesh: MeshData): void {
  expect(mesh.indices.length).toBeGreaterThan(0);
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const ids = [mesh.indices[i]!, mesh.indices[i + 1]!, mesh.indices[i + 2]!];
    for (const id of ids) expect(id).toBeLessThan(mesh.positions.length / 3);
    const [a, b, c] = ids.map((id) => vertex(mesh, id));
    if (!a || !b || !c) throw new Error('Missing triangle');
    expect((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])).toBeGreaterThan(0);
  }
}
const north: WaterPoint[] = [
  { x: 50, y: 100, levelM: 400 },
  { x: 50, y: 200, levelM: 399 },
  { x: 50, y: 300, levelM: 398 },
];

describe('buildWaterRibbon acceptance', () => {
  it('builds horizontal left/right pairs, world coordinates, UVs, upward normals and winding', () => {
    const mesh = buildWaterRibbon(north, 20);
    expect(mesh.anchor).toEqual({ x: 50, y: 400, z: -100 });
    expect(mesh.positions).toBeInstanceOf(Float32Array);
    expect(mesh.normals).toBeInstanceOf(Float32Array);
    expect(mesh.uvs).toBeInstanceOf(Float32Array);
    expect(mesh.indices).toBeInstanceOf(Uint32Array);
    expect(mesh.positions).toHaveLength(18);
    expect(mesh.normals).toHaveLength(18);
    expect(mesh.uvs).toHaveLength(12);
    expect(mesh.indices).toHaveLength(12);
    for (let i = 0; i < 3; i++) {
      expect(vertex(mesh, i * 2)).toEqual([-10, -i || 0, -100 * i || 0]);
      expect(vertex(mesh, i * 2 + 1)).toEqual([10, -i || 0, -100 * i || 0]);
      const left = vertex(mesh, i * 2),
        right = vertex(mesh, i * 2 + 1);
      expect(Math.hypot(right[0] - left[0], right[1] - left[1], right[2] - left[2])).toBe(20);
      expect(Array.from(mesh.uvs.slice(i * 4, i * 4 + 4))).toEqual([0, i * 5, 1, i * 5]);
    }
    for (let i = 0; i < 6; i++)
      expect(Array.from(mesh.normals.slice(i * 3, i * 3 + 3))).toEqual([0, 1, 0]);
    upward(mesh);
  });

  it('places the left bank north (negative world Z) when flowing east', () => {
    const mesh = buildWaterRibbon(
      [
        { x: 10, y: 20, levelM: 100 },
        { x: 110, y: 20, levelM: 100 },
      ],
      20,
    );
    expect(vertex(mesh, 0)).toEqual([0, 0, -10]);
    expect(vertex(mesh, 1)).toEqual([0, 0, 10]);
    expect(vertex(mesh, 2)).toEqual([100, 0, -10]);
    expect(vertex(mesh, 3)).toEqual([100, 0, 10]);
    upward(mesh);
  });

  it('keeps exact width at a 90 degree bend using the normalized neighbour chord', () => {
    const mesh = buildWaterRibbon(
      [
        { x: 0, y: 0, levelM: 100 },
        { x: 0, y: 100, levelM: 99 },
        { x: 100, y: 100, levelM: 98 },
      ],
      20,
    );
    expect(mesh.positions).toHaveLength(18);
    expect(mesh.indices).toHaveLength(12);
    // At the corner, the chord (100,100) puts each bank 10/sqrt(2) along each axis.
    expect(vertex(mesh, 2)[0]).toBeCloseTo(-7.07106781, 4);
    expect(vertex(mesh, 2)[2]).toBeCloseTo(-107.07106781, 4);
    for (let i = 0; i < 3; i++) {
      const l = vertex(mesh, i * 2),
        r = vertex(mesh, i * 2 + 1);
      expect(Math.abs(Math.hypot(r[0] - l[0], r[2] - l[2]) - 20)).toBeLessThanOrEqual(1e-4);
      expect(l[1]).toBe(-i || 0);
      expect(r[1]).toBe(l[1]);
    }
    upward(mesh);
  });

  it.each([0, 1])('rejects %s points', (count) => {
    expect(() => buildWaterRibbon(north.slice(0, count), 20)).toThrow(RangeError);
    expect(() => buildWaterRibbon(north.slice(0, count), 20)).toThrow(/point/i);
  });
  it.each([0, -1, NaN, Infinity])('rejects invalid ribbon width %s', (width) => {
    expect(() => buildWaterRibbon(north, width)).toThrow(RangeError);
    expect(() => buildWaterRibbon(north, width)).toThrow(/width/i);
  });
});
