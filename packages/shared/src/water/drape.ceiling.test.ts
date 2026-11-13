import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import type { Vec2 } from '../geo/projection.ts';
import { drapeRiver, type HeightAt } from './drape.ts';

const east: Vec2[] = [
  { x: 0, y: 0 },
  { x: 320, y: 0 },
];
const flat: HeightAt = () => 100;
const valley: HeightAt = ({ y }) => 100 + 0.5 * Math.abs(y);

// Describe the optional API under test while retaining strict callback types before B2.
const drapeWithCeiling: (
  centerline: readonly Vec2[],
  widthM: number,
  heightAt: HeightAt,
  ceilingAt?: HeightAt,
) => ReturnType<typeof drapeRiver> = drapeRiver;

function singleRun(height: HeightAt, ceiling: HeightAt) {
  const runs = drapeWithCeiling(east, 40, height, ceiling);
  expect(runs).toHaveLength(1);
  expect(runs[0]).toHaveLength(21);
  return runs[0]!;
}

describe('drapeRiver ceiling acceptance', () => {
  it('preserves flat levels and the three-argument result under a high ceiling', () => {
    const runs = drapeWithCeiling(east, 40, flat, () => 150);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toHaveLength(21);
    for (const p of runs[0]!) expect(p.levelM).toBe(101.5);
    expect(runs).toEqual(drapeRiver(east, 40, flat));
  });

  it('caps the natural 110 m V-valley level at 105 m', () => {
    for (const p of singleRun(valley, () => 105)) expect(p.levelM).toBe(105);
  });

  it('keeps a ceiling exactly at minimum depth and drops one 0.1 m lower', () => {
    for (const p of singleRun(flat, () => 101.5)) expect(p.levelM).toBe(101.5);
    expect(drapeWithCeiling(east, 40, flat, () => 101.4)).toEqual([]);
  });

  it('splits a low-ceiling gap into two 13-sample runs', () => {
    const runs = drapeWithCeiling(
      [
        { x: 0, y: 0 },
        { x: 500, y: 0 },
      ],
      40,
      flat,
      ({ x }) => (x >= 200 && x < 300 ? 100 : undefined),
    );
    expect(runs).toHaveLength(2);
    expect(runs.map((run) => run.length)).toEqual([13, 13]);
    for (const p of runs[0]!) expect(p.x).toBeLessThan(200);
    for (const p of runs[1]!) expect(p.x).toBeGreaterThanOrEqual(300);
    for (const p of runs.flat()) expect(p.levelM).toBe(101.5);
  });

  it('caps raw values before smoothing and caps the final level again', () => {
    const points = singleRun(valley, ({ x }) => (x >= 144 && x <= 176 ? 104 : undefined));
    points.forEach((p, i) => expect(p.x).toBe(i * 16));
    for (const i of [9, 10, 11]) expect(points[i]!.levelM).toBeCloseTo(104, 9);
    // Windows at 8 and 12 contain three capped raws: (6 * 110 + 3 * 104) / 9 = 108.
    for (const i of [8, 12]) expect(points[i]!.levelM).toBeCloseTo(108, 9);
    // Windows at 5 and 15 contain one capped raw: (8 * 110 + 104) / 9.
    for (const i of [5, 15]) expect(points[i]!.levelM).toBeCloseTo((8 * 110 + 104) / 9, 9);
    for (const i of [4, 16, 0, 20]) expect(points[i]!.levelM).toBeCloseTo(110, 9);
  });

  it('evaluates the ceiling at the centre rather than bank offsets', () => {
    for (const p of singleRun(valley, ({ y }) => (y === 0 ? 103 : 0))) expect(p.levelM).toBe(103);
  });

  it('matches the analytic capped V-valley level for random slopes and widths', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 3, noNaN: true }),
        fc.double({ min: 5, max: 120, noNaN: true }),
        fc.double({ min: 0, max: 30, noNaN: true }),
        (s, width, k) => {
          const c = 301.5 + k;
          const runs = drapeWithCeiling(
            east,
            width,
            ({ y }) => 300 + s * Math.abs(y),
            () => c,
          );
          expect(runs).toHaveLength(1);
          expect(runs[0]).toHaveLength(21);
          const expected = Math.min(300 + Math.min(20, Math.max(1.5, (s * width) / 2)), c);
          for (const p of runs[0]!) expect(Math.abs(p.levelM - expected)).toBeLessThanOrEqual(1e-6);
        },
      ),
      { numRuns: 100, seed: 20261112 },
    );
  });
});
