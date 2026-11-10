import { haversineDistance } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import type { OsmWay } from './overpass.ts';
import { buildRoadGraph, routeThroughWaypoints } from './road-graph.ts';

const origin = { lat: 23, lon: 105 };
const point = (northM: number, eastM = 0) => ({
  lat: origin.lat + northM / 111_000,
  lon: origin.lon + eastM / (111_000 * Math.cos((origin.lat * Math.PI) / 180)),
});
const named = (name: string, position: { lat: number; lon: number }) => ({ name, ...position });
const way = (
  id: number,
  nodes: number[],
  geometry: Array<{ lat: number; lon: number }>,
  ref = '',
): OsmWay => ({ id, nodes, geometry, tags: { highway: 'primary', ref } });
const options = { preferredRef: /4C/, nonPreferredCostFactor: 3 };

function expectSimpleRoute(
  route: ReturnType<typeof routeThroughWaypoints>,
  start: number,
  end: number,
) {
  expect(new Set(route.nodeIds).size).toBe(route.nodeIds.length);
  expect(route.path).toHaveLength(route.nodeIds.length);
  expect(route.nodeIds[0]).toBe(start);
  expect(route.nodeIds.at(-1)).toBe(end);
}

describe('routeThroughWaypoints loop removal', () => {
  it('cuts a dead-end spur excursion and measures the remaining preferred main road', () => {
    const a = point(0);
    const b = point(300);
    const c = point(600);
    const s = point(300, 250);
    const graph = buildRoadGraph(
      [way(1, [1, 2, 3], [a, b, c], 'QL4C'), way(2, [2, 4], [b, s])],
      options,
    );

    const route = routeThroughWaypoints(graph, [named('A', a), named('S', s), named('C', c)], {
      maxSnapM: 1,
    });
    const mainRoadLength = haversineDistance(a, b) + haversineDistance(b, c);

    expect(route.nodeIds).toEqual([1, 2, 3]);
    expect(route.path).toEqual([a, b, c]);
    expect(route.lengthM).toBeCloseTo(mainRoadLength, 2);
    expect(route.preferredLengthM).toBeCloseTo(mainRoadLength, 2);
    expectSimpleRoute(route, 1, 3);
  });

  it('cuts the full excursion along a multi-node dead-end spur', () => {
    const a = point(0);
    const b = point(300);
    const c = point(600);
    const s1 = point(300, 120);
    const s2 = point(300, 250);
    const graph = buildRoadGraph(
      [way(1, [1, 2, 3], [a, b, c], 'QL4C'), way(2, [2, 4, 5], [b, s1, s2])],
      options,
    );

    const route = routeThroughWaypoints(graph, [named('A', a), named('S2', s2), named('C', c)], {
      maxSnapM: 1,
    });

    expect(route.nodeIds).toEqual([1, 2, 3]);
    expect(route.path).toEqual([a, b, c]);
    expect(route.lengthM).toBeCloseTo(haversineDistance(a, b) + haversineDistance(b, c), 2);
    expect(route.preferredLengthM).toBeCloseTo(route.lengthM, 2);
    expectSimpleRoute(route, 1, 3);
  });

  it('keeps a straight route unchanged when there is no loop', () => {
    const a = point(0);
    const b = point(300);
    const c = point(600);
    const graph = buildRoadGraph([way(1, [1, 2, 3], [a, b, c], 'QL4C')], options);

    const route = routeThroughWaypoints(graph, [named('A', a), named('B', b), named('C', c)], {
      maxSnapM: 1,
    });

    expect(route.nodeIds).toEqual([1, 2, 3]);
    expect(route.path).toEqual([a, b, c]);
    expectSimpleRoute(route, 1, 3);
  });

  it('cuts a repeated-node loop even when it is not a dead end', () => {
    const a = point(0);
    const b = point(300);
    const c = point(600);
    const d = point(300, 120);
    const e = point(450, 220);
    const graph = buildRoadGraph(
      [way(1, [1, 2, 3], [a, b, c], 'QL4C'), way(2, [2, 4, 5, 2], [b, d, e, b])],
      options,
    );

    const route = routeThroughWaypoints(
      graph,
      [named('A', a), named('B1', b), named('D', d), named('E', e), named('B2', b), named('C', c)],
      { maxSnapM: 1 },
    );

    expect(route.nodeIds).toEqual([1, 2, 3]);
    expect(route.path).toEqual([a, b, c]);
    expect(route.lengthM).toBeCloseTo(haversineDistance(a, b) + haversineDistance(b, c), 2);
    expect(route.preferredLengthM).toBeCloseTo(route.lengthM, 2);
    expectSimpleRoute(route, 1, 3);
  });
});
