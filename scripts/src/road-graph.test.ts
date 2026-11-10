import { haversineDistance } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import type { OsmWay } from './overpass.ts';
import { buildRoadGraph, nearestNode, routeThroughWaypoints, shortestPath } from './road-graph.ts';

const p = (lat: number, lon: number) => ({ lat, lon });
const named = (name: string, lat: number, lon: number) => ({ name, lat, lon });
const way = (
  id: number,
  nodes: number[],
  geometry: Array<{ lat: number; lon: number }>,
  ref = '',
): OsmWay => ({
  id,
  nodes,
  geometry,
  tags: { highway: 'primary', ref },
});
const options = { preferredRef: /4C/, nonPreferredCostFactor: 3 };

describe('road graph', () => {
  it('connects ways at a shared OSM node and measures actual length', () => {
    const a = p(0, 0),
      b = p(0, 0.01),
      c = p(0, 0.02);
    const graph = buildRoadGraph(
      [way(1, [1, 2], [a, b], 'QL4C'), way(2, [2, 3], [b, c], 'QL4C')],
      options,
    );
    expect(shortestPath(graph, 1, 3)).toEqual([1, 2, 3]);
    const route = routeThroughWaypoints(graph, [named('A', 0, 0), named('C', 0, 0.02)], {
      maxSnapM: 1,
    });
    const length = haversineDistance(a, b) + haversineDistance(b, c);
    expect(route.lengthM).toBeCloseTo(length, 6);
    expect(route.preferredLengthM).toBeCloseTo(length, 6);
    expect(route.path).toEqual([a, b, c]);
  });

  it('chooses a longer preferred way when its cost beats a short alternative', () => {
    const a = p(0, 0),
      b = p(0.01, 0.01),
      c = p(0, 0.02),
      d = p(0, 0.01);
    const graph = buildRoadGraph(
      [way(1, [1, 2, 3], [a, b, c], 'QL4C'), way(2, [1, 4, 3], [a, d, c])],
      options,
    );
    expect(shortestPath(graph, 1, 3)).toEqual([1, 2, 3]);
    const route = routeThroughWaypoints(graph, [named('A', 0, 0), named('C', 0, 0.02)], {
      maxSnapM: 1,
    });
    expect(route.preferredLengthM).toBeCloseTo(route.lengthM, 6);
  });

  it('chooses a short alternative when the preferred way costs too much', () => {
    const a = p(0, 0),
      b = p(0.05, 0.01),
      c = p(0, 0.02),
      d = p(0, 0.01);
    const graph = buildRoadGraph(
      [way(1, [1, 2, 3], [a, b, c], 'QL4C'), way(2, [1, 4, 3], [a, d, c])],
      options,
    );
    expect(shortestPath(graph, 1, 3)).toEqual([1, 4, 3]);
    expect(
      routeThroughWaypoints(graph, [named('A', 0, 0), named('C', 0, 0.02)], { maxSnapM: 1 })
        .preferredLengthM,
    ).toBe(0);
  });

  it('joins three waypoint legs without repeating their shared node', () => {
    const graph = buildRoadGraph(
      [way(1, [1, 2, 3], [p(0, 0), p(0, 0.01), p(0, 0.02)], 'QL4C')],
      options,
    );
    const route = routeThroughWaypoints(
      graph,
      [named('A', 0, 0), named('B', 0, 0.01), named('C', 0, 0.02)],
      { maxSnapM: 1 },
    );
    expect(route.nodeIds).toEqual([1, 2, 3]);
    expect(shortestPath(graph, 2, 2)).toEqual([2]);
  });

  it('separately sums preferred and total distance across mixed ways', () => {
    const a = p(0, 0);
    const b = p(0, 0.01);
    const c = p(0, 0.02);
    const graph = buildRoadGraph([way(1, [1, 2], [a, b], 'QL4C'), way(2, [2, 3], [b, c])], options);
    const route = routeThroughWaypoints(graph, [named('A', 0, 0), named('C', 0, 0.02)], {
      maxSnapM: 1,
    });
    expect(route.lengthM).toBeCloseTo(haversineDistance(a, b) + haversineDistance(b, c), 6);
    expect(route.preferredLengthM).toBeCloseTo(haversineDistance(a, b), 6);
  });

  it('reports names for disconnected legs and distant snaps', () => {
    const graph = buildRoadGraph(
      [way(1, [1, 2], [p(0, 0), p(0, 0.01)]), way(2, [3, 4], [p(1, 1), p(1, 1.01)])],
      options,
    );
    expect(() =>
      routeThroughWaypoints(graph, [named('Start', 0, 0), named('End', 1, 1)], { maxSnapM: 1 }),
    ).toThrow(/Start.*End/);
    expect(() =>
      routeThroughWaypoints(graph, [named('Start', 0, 0), named('Far', 10, 10)], { maxSnapM: 100 }),
    ).toThrow('Far');
    expect(() => routeThroughWaypoints(graph, [named('Only', 0, 0)], { maxSnapM: 1 })).toThrow();
    expect(() => nearestNode(buildRoadGraph([], options), p(0, 0))).toThrow('empty');
  });
});
