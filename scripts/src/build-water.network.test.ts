import { describe, expect, it } from 'vitest';
import { EARTH_RADIUS_M, type HeightAt, type River } from '@phuot/shared';
import { buildWater, ROAD_FREEBOARD_M, ROAD_MARGIN_M, type WaterConfig } from './build-water.ts';
import type { OsmWay } from './overpass.ts';

type RoadPoint = { x: number; y: number; elevM: number };
const origin = { lat: 23, lon: 105 };
const config: WaterConfig = { widths: { 'Nho Quế': 40 }, defaultWidthM: 20 };
const valley: HeightAt = ({ y }) => 500 + 0.5 * Math.abs(y);
const metersPerDegree = (EARTH_RADIUS_M * Math.PI) / 180;

function at(x: number, y: number) {
  return {
    lat: 23 + y / metersPerDegree,
    lon: 105 + x / (metersPerDegree * Math.cos((23 * Math.PI) / 180)),
  };
}

function way(id: number, startX = 0): OsmWay {
  return {
    id,
    nodes: [id * 2, id * 2 + 1],
    geometry: [at(startX, 0), at(startX + 400, 0)],
    tags: { waterway: 'river', name: 'Nho Quế' },
  };
}

function parallel(y: number, elevM: number, startX = 0): readonly RoadPoint[] {
  return [
    { x: startX - 100, y, elevM },
    { x: startX + 500, y, elevM },
  ];
}

const river = way(42);
const mainRoad = parallel(40, 520);

function expectLevel(rivers: readonly River[], levelM: number): void {
  expect(rivers.length).toBe(1);
  expect(rivers[0]!.points.length).toBeGreaterThanOrEqual(26);
  expect([
    ...new Set(rivers.flatMap((entry) => entry.points.map((point) => point.levelM))),
  ]).toEqual([levelM]);
}

describe('buildWater network road ceilings', () => {
  it('4. lowers or removes water below a crossing extra road exactly as for a main road', () => {
    const natural = buildWater([river], { origin, points: mainRoad }, valley, config);
    expectLevel(natural, 510);
    for (const elevM of [506, 501]) {
      const crossing: readonly RoadPoint[] = [
        { x: 200, y: -300, elevM },
        { x: 200, y: 300, elevM },
      ];
      const expected = buildWater([river], { origin, points: crossing }, valley, config);
      const actual = buildWater(
        [river],
        { origin, points: mainRoad, extraRoads: [crossing] },
        valley,
        config,
      );
      expect(actual).toEqual(expected);
      expect(actual.length).toBeGreaterThan(0);
      const nearby = actual.flatMap((entry) =>
        entry.points.filter((point) => Math.abs(point.x - 200) <= entry.widthM / 2 + ROAD_MARGIN_M),
      );
      if (elevM === 501) expect(nearby).toEqual([]);
      else {
        expect(nearby.length).toBeGreaterThan(0);
        expect(Math.max(...nearby.map((point) => point.levelM))).toBeLessThanOrEqual(
          elevM - ROAD_FREEBOARD_M,
        );
      }
    }
  });

  it('5. ignores an extra road beyond the 32 m bank margin and includes the exact boundary', () => {
    const natural = buildWater([river], { origin, points: mainRoad }, valley, config);
    // Existing road tests measure the margin from the bank: width / 2 + 32 from centreline.
    const edgeM = config.widths['Nho Quế']! / 2 + ROAD_MARGIN_M;
    const outside = buildWater(
      [river],
      { origin, points: mainRoad, extraRoads: [parallel(edgeM + 1, 506)] },
      valley,
      config,
    );
    expect(outside).toEqual(natural);
    expectLevel(outside, 510);
    const boundary = buildWater(
      [river],
      { origin, points: mainRoad, extraRoads: [parallel(edgeM, 506)] },
      valley,
      config,
    );
    expectLevel(boundary, 506 - ROAD_FREEBOARD_M);
    expect(boundary).toEqual(
      buildWater([river], { origin, points: parallel(edgeM, 506) }, valley, config),
    );
  });

  it('6. does not retain a river 10 km from the main corridor merely because an extra road is near', () => {
    const distant = way(99, 10_000);
    const result = buildWater(
      [river, distant],
      { origin, points: mainRoad, extraRoads: [parallel(40, 520, 10_000)] },
      valley,
      config,
    );
    expect(result.map((entry) => entry.id)).toEqual(['way/42#0']);
    expect(result).toEqual(buildWater([river], { origin, points: mainRoad }, valley, config));
  });

  it('7. preserves the complete legacy result when extraRoads is omitted or empty', () => {
    const legacy = buildWater([river], { origin, points: mainRoad }, valley, config);
    expectLevel(legacy, 510);
    expect(buildWater([river], { origin, points: mainRoad }, valley, config)).toEqual(legacy);
    expect(
      buildWater([river], { origin, points: mainRoad, extraRoads: [] }, valley, config),
    ).toEqual(legacy);
  });
});
