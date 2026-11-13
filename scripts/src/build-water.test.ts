import { describe, expect, it } from 'vitest';
import { EARTH_RADIUS_M, WaterFileSchema, type River, type HeightAt } from '@phuot/shared';

import { buildWater, type WaterConfig } from './build-water.ts';
import type { OsmWay } from './overpass.ts';

const origin = { lat: 23, lon: 105 };
const route = { origin };
const config: WaterConfig = { widths: { 'Nho Quế': 40 }, defaultWidthM: 20 };
const flat: HeightAt = () => 500;
// Independent fixture coordinates, not the production projection used as its own oracle.
const metersPerDegree = (EARTH_RADIUS_M * Math.PI) / 180;
function at(x: number, y: number) {
  return {
    lat: 23 + y / metersPerDegree,
    lon: 105 + x / (metersPerDegree * Math.cos((23 * Math.PI) / 180)),
  };
}
function way(
  id: number,
  nodes: number[],
  xs: number[],
  tags: Record<string, string> = { waterway: 'river', name: 'Nho Quế' },
  y = 0,
): OsmWay {
  return { id, nodes, geometry: xs.map((x) => at(x, y)), tags };
}
function riverAt(rivers: River[], index: number): River {
  expect(rivers.length).toBeGreaterThan(index);
  return rivers[index]!;
}
function length(river: River): number {
  return river.points.slice(1).reduce((total, p, i) => {
    const prev = river.points[i]!;
    return total + Math.hypot(p.x - prev.x, p.y - prev.y);
  }, 0);
}

describe('buildWater acceptance', () => {
  it('projects a named river, applies configured width, rounds all fields and passes schema', () => {
    const rivers = buildWater([way(42, [1, 2], [80, 480], undefined, 120)], route, flat, config);
    expect(rivers).toHaveLength(1);
    const river = riverAt(rivers, 0);
    expect(river).toMatchObject({ id: 'way/42#0', name: 'Nho Quế', widthM: 40 });
    expect(river.points.length).toBeGreaterThanOrEqual(26);
    expect(river.points[0]!.x).toBeCloseTo(80, 1);
    expect(river.points[0]!.y).toBeCloseTo(120, 1);
    expect(river.points.at(-1)!.x).toBeCloseTo(480, 1);
    expect(river.points.at(-1)!.y).toBeCloseTo(120, 1);
    for (const p of river.points) {
      expect(p.levelM).toBe(501.5);
      for (const value of [p.x, p.y, p.levelM])
        expect(Math.abs(value * 10 - Math.round(value * 10))).toBeLessThanOrEqual(1e-8);
    }
    // A fractional height makes rounding observable for elevation too.
    const fractional = buildWater(
      [way(42, [1, 2], [80.34, 480.34], undefined, 120.26)],
      route,
      () => 500.26,
      config,
    );
    expect(riverAt(fractional, 0).points[0]).toEqual({ x: 80.3, y: 120.3, levelM: 501.8 });
    const file = {
      schemaVersion: 1,
      routeId: 'ha-giang',
      generatedAt: '2026-11-12T00:00:00Z',
      attribution: ['© OpenStreetMap contributors'],
      rivers,
    };
    expect(WaterFileSchema.parse(file)).toEqual(file);
  });

  it.each<Record<string, string>>([{ waterway: 'river', name: 'Unknown' }, { waterway: 'river' }])(
    'uses default width for %j',
    (tags) => {
      const rivers = buildWater([way(1, [1, 2], [0, 400], tags)], route, flat, config);
      expect(rivers).toHaveLength(1);
      expect(riverAt(rivers, 0)).toMatchObject({ name: tags.name ?? '', widthM: 20 });
    },
  );

  it('keeps only waterway=river, excluding streams, canals, highways and absent tags', () => {
    const ways = [
      way(1, [1, 2], [0, 400]),
      way(2, [3, 4], [0, 400], { waterway: 'stream' }),
      way(3, [5, 6], [0, 400], { waterway: 'canal' }),
      way(4, [7, 8], [0, 400], { highway: 'primary' }),
      way(5, [9, 10], [0, 400], {}),
    ];
    expect(buildWater(ways, route, flat, config).map((river: River) => river.id)).toEqual([
      'way/1#0',
    ]);
  });

  it('joins three shuffled ways in flow order using the source way ID, not the smallest ID', () => {
    const ways = [
      way(3, [2, 3], [150, 300]),
      way(7, [3, 4], [300, 450]),
      way(90, [1, 2], [0, 150]),
    ];
    const result = buildWater(ways, route, flat, config);
    expect(result).toHaveLength(1);
    const river = riverAt(result, 0);
    expect(river.id).toBe('way/90#0');
    // 450/16 is nonintegral, avoiding projection roundoff at a ceil boundary: 29 segments.
    expect(river.points).toHaveLength(30);
    river.points.forEach((p, i) => {
      expect(Math.abs(p.x - (i * 450) / 29)).toBeLessThanOrEqual(0.051);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(0.051);
      if (i > 0) expect(p.x).toBeGreaterThan(river.points[i - 1]!.x);
    });
    expect(buildWater([...ways].reverse(), route, flat, config)).toEqual(result);
  });

  it('chooses the smallest successor ID at a branch and uses every way once', () => {
    const ways = [
      way(20, [2, 4], [150, 350]),
      way(90, [1, 2], [0, 150]),
      way(3, [2, 3], [150, 450]),
    ];
    const result = buildWater(ways, route, flat, config);
    expect(result.map((river: River) => river.id)).toEqual(['way/20#0', 'way/90#0']);
    expect(riverAt(result, 0).points[0]!.x).toBeCloseTo(150, 1);
    expect(riverAt(result, 0).points.at(-1)!.x).toBeCloseTo(350, 1);
    expect(riverAt(result, 1).points[0]!.x).toBeCloseTo(0, 1);
    expect(riverAt(result, 1).points.at(-1)!.x).toBeCloseTo(450, 1);
    expect(buildWater([...ways].reverse(), route, flat, config)).toEqual(result);
  });

  it('starts a closed chain at the smallest way ID and preserves its direction', () => {
    const ways: OsmWay[] = [
      { id: 30, nodes: [1, 2], geometry: [at(0, 0), at(200, 0)], tags: { waterway: 'river' } },
      { id: 4, nodes: [2, 3], geometry: [at(200, 0), at(200, 200)], tags: { waterway: 'river' } },
      { id: 10, nodes: [3, 1], geometry: [at(200, 200), at(0, 0)], tags: { waterway: 'river' } },
    ];
    const result = buildWater(ways, route, flat, config);
    expect(result).toHaveLength(1);
    const river = riverAt(result, 0);
    expect(river.id).toBe('way/4#0');
    expect(river.points[0]).toEqual({ x: 200, y: 0, levelM: 501.5 });
    expect(river.points.at(-1)).toEqual(river.points[0]);
    expect(river.points[1]!.y).toBeGreaterThan(0);
    expect(length(river)).toBeGreaterThan(650);
    expect(buildWater([...ways].reverse(), route, flat, config)).toEqual(result);
  });

  it('does not join different names sharing an endpoint node', () => {
    const result = buildWater(
      [way(1, [1, 2], [0, 200]), way(2, [2, 3], [200, 400], { waterway: 'river', name: 'Other' })],
      route,
      flat,
      config,
    );
    expect(result.map((river: River) => [river.id, river.name])).toEqual([
      ['way/1#0', 'Nho Quế'],
      ['way/2#0', 'Other'],
    ]);
  });

  it('joins unnamed ways under their common empty name', () => {
    const tags = { waterway: 'river' };
    const result = buildWater(
      [way(2, [2, 3], [200, 450], tags), way(9, [1, 2], [0, 200], tags)],
      route,
      flat,
      config,
    );
    expect(result).toHaveLength(1);
    expect(riverAt(result, 0)).toMatchObject({ id: 'way/9#0', name: '', widthM: 20 });
    expect(riverAt(result, 0).points.at(-1)!.x).toBeCloseTo(450, 1);
  });

  it('does not reverse a way whose last node equals the previous last node', () => {
    const result = buildWater(
      [way(1, [1, 2], [0, 200]), way(2, [3, 2], [400, 200])],
      route,
      flat,
      config,
    );
    expect(result.map((river: River) => river.id)).toEqual(['way/1#0', 'way/2#0']);
    expect(riverAt(result, 1).points[0]!.x).toBeCloseTo(400, 1);
    expect(riverAt(result, 1).points.at(-1)!.x).toBeCloseTo(200, 1);
  });

  it('splits a missing middle into consecutively numbered rivers', () => {
    const result = buildWater(
      [way(8, [1, 2], [0, 500])],
      route,
      ({ x }) => (x >= 200 && x < 300 ? undefined : 500),
      config,
    );
    expect(result.map((river: River) => river.id)).toEqual(['way/8#0', 'way/8#1']);
    for (const p of riverAt(result, 0).points) expect(p.x).toBeLessThan(200);
    for (const p of riverAt(result, 1).points) expect(p.x).toBeGreaterThanOrEqual(300);
    for (const river of result) expect(length(river)).toBeGreaterThanOrEqual(100);
  });

  it('drops short original runs then renumbers surviving runs from zero', () => {
    const result = buildWater(
      [way(8, [1, 2], [0, 900])],
      route,
      ({ x }) => ((x >= 70 && x < 200) || (x >= 450 && x < 600) ? undefined : 500),
      config,
    );
    expect(result.map((river: River) => river.id)).toEqual(['way/8#0', 'way/8#1']);
    for (const p of riverAt(result, 0).points) {
      expect(p.x).toBeGreaterThanOrEqual(200);
      expect(p.x).toBeLessThan(450);
    }
    for (const p of riverAt(result, 1).points) expect(p.x).toBeGreaterThanOrEqual(600);
    for (const river of result) expect(length(river)).toBeGreaterThanOrEqual(100);
  });

  it('sorts numerically by source ID then run, independently of input order', () => {
    const ways = [way(10, [1, 2], [0, 500]), way(2, [3, 4], [0, 400], undefined, 100)];
    const height: HeightAt = ({ x, y }) =>
      Math.abs(y) < 1 && x >= 200 && x < 300 ? undefined : 500;
    const result = buildWater(ways, route, height, config);
    expect(result.map((river: River) => river.id)).toEqual(['way/2#0', 'way/10#0', 'way/10#1']);
    expect(buildWater(ways, route, height, config)).toEqual(result);
    expect(buildWater([...ways].reverse(), route, height, config)).toEqual(result);
  });

  it('discards a whole short river', () => {
    expect(buildWater([way(1, [1, 2], [0, 80])], route, flat, config)).toEqual([]);
  });

  it('returns no rivers outside the terrain coverage', () => {
    expect(buildWater([way(1, [1, 2], [0, 400])], route, () => undefined, config)).toEqual([]);
  });
});
