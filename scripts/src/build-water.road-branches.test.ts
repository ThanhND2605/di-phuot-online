import { describe, expect, it } from 'vitest';
import { EARTH_RADIUS_M, type HeightAt, type River } from '@phuot/shared';

import { buildWater, type WaterConfig } from './build-water.ts';
import type { OsmWay } from './overpass.ts';

const origin = { lat: 23, lon: 105 };
const config: WaterConfig = { widths: { 'Nho Quế': 40 }, defaultWidthM: 20 };
const valley: HeightAt = ({ y }) => 500 + 0.5 * Math.abs(y);
type RoadPoint = { x: number; y: number; elevM: number };
const metersPerDegree = (EARTH_RADIUS_M * Math.PI) / 180;

function at(x: number, y: number) {
  return {
    lat: 23 + y / metersPerDegree,
    lon: 105 + x / (metersPerDegree * Math.cos((23 * Math.PI) / 180)),
  };
}

const river: OsmWay = {
  id: 42,
  nodes: [1, 2],
  geometry: [at(0, 0), at(400, 0)],
  tags: { waterway: 'river', name: 'Nho Quế' },
};

function hairpin(yA: number, eA: number, yB: number, eB: number): RoadPoint[] {
  return [
    { x: -100, y: yA, elevM: eA },
    { x: 500, y: yA, elevM: eA },
    { x: 500, y: yB, elevM: eB },
    { x: -100, y: yB, elevM: eB },
  ];
}

function build(points: readonly RoadPoint[]): River[] {
  return buildWater([river], { origin, points }, valley, config);
}

function expectSingleLevel(rivers: River[], level: number): void {
  expect(rivers).toHaveLength(1);
  expect(rivers[0]!.points.length).toBeGreaterThanOrEqual(26);
  for (const point of rivers[0]!.points) expect(point.levelM).toBe(level);
}

describe('buildWater road ceilings across nearby road branches', () => {
  it('uses the lower elevation among both nearby branches', () => {
    expectSingleLevel(build(hairpin(5, 506, -15, 504)), 502.5);
  });

  it('drops water when the lower nearby branch is below minimum depth', () => {
    expect(build(hairpin(5, 506, -15, 502))).toEqual([]);
  });

  it('keeps the result when the lower branch is the nearer branch', () => {
    expectSingleLevel(build(hairpin(5, 504, -15, 506)), 502.5);
  });

  it('ignores a lower branch outside the road corridor', () => {
    expectSingleLevel(build(hairpin(5, 506, -53, 490)), 504.5);
  });

  it('includes a lower branch exactly at the road corridor edge', () => {
    expectSingleLevel(build(hairpin(5, 506, -51, 503)), 501.5);
  });

  it('is independent of the hairpin point order', () => {
    const points = hairpin(5, 506, -15, 504);
    expect(build([...points].reverse())).toEqual(build(points));
  });
});
