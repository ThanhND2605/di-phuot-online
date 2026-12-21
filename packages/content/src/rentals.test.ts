import { describe, expect, it } from 'vitest';
import * as shared from '@phuot/shared';
import type { NetPos, RoadNetwork } from '@phuot/shared';
import * as content from './index.ts';

interface RentalPoint {
  id: string;
  stopId: string;
  segmentId: string;
  distM: number;
}
interface StrandedApi {
  parseRentalPoints(data: unknown): RentalPoint[];
  nearestRentalByRoad(
    network: RoadNetwork,
    pos: NetPos,
    rentals: RentalPoint[],
  ): { rental: RentalPoint; distanceM: number } | null;
}
function isFunction<T extends (...args: never[]) => unknown>(value: unknown): value is T {
  return typeof value === 'function';
}
function api<K extends keyof StrandedApi>(name: K): StrandedApi[K] {
  const exports: Record<string, unknown> = shared;
  const value = exports[name];
  if (!isFunction<StrandedApi[K]>(value))
    throw new Error(`T31 D2 chưa có code: shared export ${name} phải là function`);
  return value;
}
function isRental(value: unknown): value is RentalPoint {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'stopId' in value &&
    typeof value.stopId === 'string' &&
    'segmentId' in value &&
    typeof value.segmentId === 'string' &&
    'distM' in value &&
    typeof value.distM === 'number'
  );
}
function rentals(): RentalPoint[] {
  const exports: Record<string, unknown> = content;
  const value = exports['rentalPoints'];
  if (!Array.isArray(value) || !value.every(isRental))
    throw new Error(
      'T31 D2 chưa có code/dữ liệu: content export rentalPoints phải là RentalPoint[]',
    );
  return value;
}
const stopIds = ['tp-ha-giang', 'yen-minh', 'pho-co-dong-van', 'meo-vac'];
const queries = [
  { distM: 60000, expectedStopId: 'yen-minh' },
  { distM: 150000, expectedStopId: 'pho-co-dong-van' },
  { distM: 5000, expectedStopId: 'tp-ha-giang' },
];
const { haGiangNetwork: network, haGiangRoute: route } = content;
const position = (segmentId: string, distM: number): NetPos => ({ segmentId, distM, dir: 1 });

describe('T31 D2 real rental content', () => {
  it('preflights the three expected nearest stops on the real road network, allowing ±1000 m rental placement', () => {
    for (const { distM, expectedStopId } of queries) {
      const distances = stopIds
        .map((id) => {
          const stop = route.stops.find((entry) => entry.id === id);
          if (stop === undefined) throw new Error(`Missing real route stop: ${id}`);
          return {
            id,
            distanceM: shared.networkDistanceM(
              network,
              position(route.id, distM),
              position(route.id, stop.distM),
            ),
          };
        })
        .sort((a, b) => a.distanceM - b.distanceM);
      const first = distances[0];
      const second = distances[1];
      if (first === undefined || second === undefined)
        throw new Error('Missing real route candidates');
      expect(first.id).toBe(expectedStopId);
      // Moving either candidate by 1000 m cannot reverse this ordering.
      expect(second.distanceM - first.distanceM).toBeGreaterThan(2000);
    }
  });
  it('exports exactly four distinct, schema-validated rental points in route order', () => {
    const points = rentals();
    expect(points).toHaveLength(4);
    expect(points.map((point) => point.stopId)).toEqual(stopIds);
    expect(new Set(points.map((point) => point.id)).size).toBe(4);
    expect(api('parseRentalPoints')(points)).toEqual(points);
  });
  it('places every rental on the main segment within 1000 m of its matching route stop', () => {
    const points = rentals();
    expect(points).toHaveLength(4);
    const main = network.segments.find((segment) => segment.id === route.id);
    if (main === undefined) throw new Error('Missing real main segment');
    for (const point of points) {
      expect(point.segmentId).toBe(main.id);
      const stop = route.stops.find((entry) => entry.id === point.stopId);
      if (stop === undefined) throw new Error(`Rental refers to missing stop: ${point.stopId}`);
      expect(Number.isFinite(point.distM)).toBe(true);
      expect(Math.abs(point.distM - stop.distM)).toBeLessThanOrEqual(1000);
      expect(point.distM).toBeGreaterThanOrEqual(0);
      expect(point.distM).toBeLessThanOrEqual(main.lengthM);
    }
  });
  it.each(queries)(
    'finds $expectedStopId from main chainage $distM',
    ({ distM, expectedStopId }) => {
      const points = rentals();
      const from = position(route.id, distM);
      const result = api('nearestRentalByRoad')(network, from, points);
      if (result === null) throw new Error('Expected a reachable real rental');
      expect(result.rental.stopId).toBe(expectedStopId);
      expect(points).toContainEqual(result.rental);
      const distances = points.map((point) =>
        shared.networkDistanceM(network, from, position(point.segmentId, point.distM)),
      );
      expect(result.distanceM).toBeCloseTo(Math.min(...distances), 6);
    },
  );
  it('reaches a real rental from a branch point with finite road distance', () => {
    const points = rentals();
    const nearest = api('nearestRentalByRoad');
    const branches = network.segments.filter((segment) => segment.id !== route.id);
    expect(branches.length).toBeGreaterThan(0);
    const reachable = branches.some((branch) => {
      const from = position(branch.id, branch.lengthM / 2);
      const result = nearest(network, from, points);
      if (result === null) return false;
      expect(points).toContainEqual(result.rental);
      expect(result.distanceM).toBeCloseTo(
        shared.networkDistanceM(
          network,
          from,
          position(result.rental.segmentId, result.rental.distM),
        ),
        6,
      );
      return Number.isFinite(result.distanceM) && result.distanceM >= 0;
    });
    expect(reachable).toBe(true);
  });
});
