import { describe, expect, it } from 'vitest';
import { createLocalProjection, parseRoute, type LatLon } from '@phuot/shared';
import { buildRoute } from './build-route.ts';
import type { RouteConfig } from './route-config.ts';

const origin = { lat: 23, lon: 105 };
const projection = createLocalProjection(origin);
const at = (x: number, y: number): LatLon => projection.toLatLon({ x, y });
const config: RouteConfig = {
  id: 'test-route',
  name: 'Test route',
  attribution: ['Test'],
  bbox: { south: 22, west: 104, north: 24, east: 106 },
  preferredRef: /4C/,
  nonPreferredCostFactor: 3,
  maxWaypointSnapM: 1000,
  waypoints: [
    { name: 'A', ...origin },
    { name: 'B', ...at(0, 1000) },
  ],
  stops: [],
  maxStopOffsetM: 250,
  elevationZoom: 13,
  densifyMaxSegmentM: 25,
  elevationSmoothingWindowM: 50,
  simplifyToleranceM: 2,
  outputMaxSegmentM: 50,
};
const sampler = async (points: readonly LatLon[]): Promise<number[]> =>
  points.map((point) => 100 + projection.toLocal(point).y / 10);
const make = (path: LatLon[], overrides: Partial<RouteConfig> = {}, sampleElevations = sampler) =>
  buildRoute({
    path,
    config: { ...config, ...overrides },
    sampleElevations,
    generatedAt: '2026-01-01T00:00:00.000Z',
  });

describe('buildRoute', () => {
  it('builds and validates a 1 km northbound route with short final segments', async () => {
    const route = await make([at(0, 0), at(0, 1000)]);
    expect(route.lengthM).toBeCloseTo(1000, 0);
    expect(route.points[0]?.distM).toBe(0);
    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1]!;
      const b = route.points[i]!;
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThanOrEqual(50.1);
    }
    expect(parseRoute(route)).toEqual(route);
  });

  it('retains an L corner and a monotone elevation profile', async () => {
    const route = await make([at(0, 0), at(0, 500), at(500, 500)]);
    expect(
      route.points.some((point) => Math.abs(point.x) < 0.1 && Math.abs(point.y - 500) < 0.1),
    ).toBe(true);
    const halfway = route.points.find((point) => Math.abs(point.distM - 500) < 1);
    expect(halfway?.elevM).toBeGreaterThan(148);
    expect(halfway?.elevM).toBeLessThan(152);
    for (let i = 1; i < route.points.length; i++) {
      expect(route.points[i]!.elevM).toBeGreaterThanOrEqual(route.points[i - 1]!.elevM);
    }
  });

  it('removes consecutive duplicate path points', async () => {
    const route = await make([at(0, 0), at(0, 0), at(0, 1000)]);
    expect(route.lengthM).toBeCloseTo(1000, 0);
  });

  it('keeps a hill from the smoothed dense profile after straight-line simplification', async () => {
    const hill = async (points: readonly LatLon[]): Promise<number[]> =>
      points.map((point) => 100 + Math.max(0, 300 - Math.abs(projection.toLocal(point).y - 500)));
    const route = await make([at(0, 0), at(0, 1000)], {}, hill);
    const midpoint = route.points.reduce((closest, point) =>
      Math.abs(point.distM - 500) < Math.abs(closest.distM - 500) ? point : closest,
    );
    expect(midpoint?.elevM).toBeGreaterThan(350);
    expect(route.points[0]?.elevM).toBeLessThan(150);
    expect(route.points.at(-1)?.elevM).toBeLessThan(150);
  });

  it('projects and sorts stops along the road', async () => {
    const route = await make([at(0, 0), at(0, 1000)], {
      stops: [
        { id: 'late', name: 'Late', kind: 'finish', ...at(0, 900) },
        { id: 'offset', name: 'Offset', kind: 'scenic', ...at(100, 400) },
      ],
    });
    expect(route.stops.map((stop) => stop.id)).toEqual(['offset', 'late']);
    expect(route.stops[0]?.offsetM).toBeCloseTo(100, 0);
    expect(route.stops[0]?.distM).toBeCloseTo(400, 0);
  });

  it('rejects a distant stop by name', async () => {
    await expect(
      make([at(0, 0), at(0, 1000)], {
        stops: [{ id: 'far', name: 'Far stop', kind: 'scenic', ...at(300, 500) }],
      }),
    ).rejects.toThrow('Far stop');
  });

  it('rejects elevation samples with the wrong count', async () => {
    await expect(make([at(0, 0), at(0, 1000)], {}, async () => [100])).rejects.toThrow(
      'Elevation sampler',
    );
  });
});
