import { describe, expect, it } from 'vitest';
import { EARTH_RADIUS_M, type HeightAt, type River } from '@phuot/shared';

import { buildWater, ROAD_MARGIN_M, ROAD_FREEBOARD_M, type WaterConfig } from './build-water.ts';
import type { OsmWay } from './overpass.ts';

const origin = { lat: 23, lon: 105 };
const config: WaterConfig = { widths: { 'Nho Quế': 40 }, defaultWidthM: 20 };
const flat: HeightAt = () => 500;
const valley: HeightAt = ({ y }) => 500 + 0.5 * Math.abs(y);
type RoadPoint = { x: number; y: number; elevM: number };
const metersPerDegree = (EARTH_RADIUS_M * Math.PI) / 180;
// Independent fixture coordinates, as in build-water.test.ts.
function at(x: number, y: number) {
  return {
    lat: 23 + y / metersPerDegree,
    lon: 105 + x / (metersPerDegree * Math.cos((23 * Math.PI) / 180)),
  };
}
function way(id: number, nodes: number[], xs: number[]): OsmWay {
  return {
    id,
    nodes,
    geometry: xs.map((x) => at(x, 0)),
    tags: { waterway: 'river', name: 'Nho Quế' },
  };
}
const river = way(42, [1, 2], [0, 400]);
function parallel(y: number, elevM: number): RoadPoint[] {
  return [
    { x: -100, y, elevM },
    { x: 500, y, elevM },
  ];
}
const crossing: RoadPoint[] = [
  { x: 200, y: -300, elevM: 501 },
  { x: 200, y: 300, elevM: 501 },
];
function build(points: readonly RoadPoint[], height: HeightAt = flat): River[] {
  const route = { origin, points };
  return buildWater([river], route, height, config);
}
function expectSingleLevel(rivers: River[], level: number): void {
  expect(rivers).toHaveLength(1);
  expect(rivers[0]!.points.length).toBeGreaterThanOrEqual(26);
  for (const p of rivers[0]!.points) expect(p.levelM).toBe(level);
}
function expectCrossingGap(rivers: River[], id: number): void {
  expect(rivers.map((r) => r.id)).toEqual([`way/${id}#0`, `way/${id}#1`]);
  for (const r of rivers) expect(r.points.length).toBeGreaterThanOrEqual(2);
  for (const p of rivers[0]!.points) expect(p.x).toBeLessThan(148);
  for (const p of rivers[1]!.points) expect(p.x).toBeGreaterThan(252);
  for (const r of rivers) for (const p of r.points) expect(p.levelM).toBe(501.5);
}

describe('buildWater road ceiling acceptance', () => {
  it('exports the 32 m margin and 1.5 m freeboard', () => {
    expect([ROAD_MARGIN_M, ROAD_FREEBOARD_M]).toEqual([32, 1.5]);
  });

  it('preserves natural flat-water levels below a high nearby road', () => {
    expectSingleLevel(build(parallel(40, 510)), 501.5);
  });

  it('drops water when the nearby road ceiling is below minimum depth', () => {
    expect(build(parallel(40, 502))).toEqual([]);
  });

  it('ignores a road 53 m away but drops water for a road 51 m away', () => {
    expectSingleLevel(build(parallel(53, 500)), 501.5);
    expect(build(parallel(51, 500))).toEqual([]);
  });

  it('splits water around a perpendicular road into consecutively numbered rivers', () => {
    expectCrossingGap(build(crossing), 42);
  });

  it('caps the natural 510 m V-valley level to road elevation minus freeboard', () => {
    expectSingleLevel(build(parallel(45, 506), valley), 504.5);
  });

  it('interpolates road elevation along the closest segment', () => {
    const rivers = build(
      [
        { x: 0, y: 40, elevM: 510 },
        { x: 400, y: 40, elevM: 502 },
      ],
      valley,
    );
    expect(rivers).toHaveLength(1);
    const points = rivers[0]!.points;
    expect(points.length).toBeGreaterThan(9);
    for (const p of points) expect(p.levelM).toBeLessThanOrEqual(508.5 - 0.02 * p.x + 0.051);
    for (const p of points.slice(4, -4))
      expect(Math.abs(p.levelM - (508.5 - 0.02 * p.x))).toBeLessThanOrEqual(0.06);
  });

  it('projects onto segment interiors even when both road vertices are 5 km away', () => {
    expect(
      build([
        { x: -5000, y: 40, elevM: 502 },
        { x: 5000, y: 40, elevM: 502 },
      ]),
    ).toEqual([]);
  });

  // Object rows prevent it.each from spreading a points array into callback arguments.
  it.each<{ points: RoadPoint[] | undefined }>([
    { points: [] },
    { points: [{ x: 0, y: 0, elevM: 500 }] },
    { points: undefined },
  ])('preserves the old result with insufficient road points: %j', ({ points }) => {
    const route = points === undefined ? { origin } : { origin, points };
    const result = buildWater([river], route, flat, config);
    expectSingleLevel(result, 501.5);
    expect(result).toEqual(buildWater([river], { origin }, flat, config));
  });

  it('is deterministic across repeated calls and shuffled joined ways', () => {
    const ways = [way(7, [1, 2], [0, 200]), way(9, [2, 3], [200, 400])];
    const route = { origin, points: crossing };
    const result = buildWater(ways, route, flat, config);
    expectCrossingGap(result, 7);
    expect(buildWater(ways, route, flat, config)).toEqual(result);
    expect(buildWater([...ways].reverse(), route, flat, config)).toEqual(result);
  });
});
