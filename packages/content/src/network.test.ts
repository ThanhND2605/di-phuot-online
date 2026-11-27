import { describe, expect, it } from 'vitest';
import {
  haversineDistance,
  networkDistanceM,
  parseRoadNetwork,
  type NetworkSegment,
  type RoadNetwork,
} from '@phuot/shared';
import raw from '../networks/ha-giang.json';
import mainRoute from '../routes/ha-giang.json';

function network(): RoadNetwork {
  return parseRoadNetwork(raw);
}

function segment(net: RoadNetwork, id: string): NetworkSegment {
  const found = net.segments.find((entry) => entry.id === id);
  if (!found) throw new Error(`Missing segment: ${id}`);
  return found;
}

function mainJunctionDistance(net: RoadNetwork, branchId: string): number {
  const matches = net.junctions.filter(
    (junction) =>
      junction.attachments.some((a) => a.segmentId === branchId && a.distM === 0) &&
      junction.attachments.some((a) => a.segmentId === 'ha-giang'),
  );
  expect(matches.length).toBe(1);
  expect(matches[0]!.attachments.length).toBe(2);
  return matches[0]!.attachments.find((a) => a.segmentId === 'ha-giang')!.distM;
}

describe('Ha Giang road network acceptance', () => {
  it('8. parses raw network JSON with the expected id and original route origin', () => {
    expect(() => parseRoadNetwork(raw)).not.toThrow();
    const net = network();
    expect(net.id).toBe('ha-giang');
    expect(net.origin).toEqual(mainRoute.origin);
  });

  it('9. preserves original main points, stops and length without resampling or smoothing', () => {
    const main = segment(network(), 'ha-giang');
    expect(main.points).toEqual(mainRoute.points);
    expect(main.stops).toEqual(mainRoute.stops);
    expect(main.lengthM).toBe(mainRoute.lengthM);
  });

  it('10. has exactly the five expected segments with plausible branch lengths', () => {
    const net = network();
    expect(net.segments.map((entry) => entry.id).sort()).toEqual([
      'ha-giang',
      'lung-cu-cot-co',
      'lung-cu-ma-le',
      'lung-cu-sa-phin',
      'vong-du-gia',
    ]);
    const violations: string[] = [];
    const bounds: readonly (readonly [string, number, number])[] = [
      ['lung-cu-sa-phin', 9000, 12500],
      ['lung-cu-ma-le', 5500, 8500],
      ['lung-cu-cot-co', 14500, 18000],
      ['vong-du-gia', 133000, 142000],
    ];
    for (const [id, min, max] of bounds) {
      const { lengthM } = segment(net, id);
      if (lengthM < min || lengthM > max)
        violations.push(`${id}: ${lengthM} outside [${min}, ${max}]`);
    }
    expect(violations).toEqual([]);
  });

  it('11. has exactly two main turnoffs at the surveyed chainages and one shared three-way junction', () => {
    const net = network();
    expect(net.junctions.length).toBe(5);
    expect(Math.abs(mainJunctionDistance(net, 'lung-cu-sa-phin') - 128512)).toBeLessThanOrEqual(
      300,
    );
    expect(Math.abs(mainJunctionDistance(net, 'lung-cu-ma-le') - 140553)).toBeLessThanOrEqual(300);
    const common = net.junctions.filter((junction) =>
      junction.attachments.some((a) => a.segmentId === 'lung-cu-cot-co' && a.distM === 0),
    );
    expect(common.length).toBe(1);
    expect(
      common[0]!.attachments.slice().sort((a, b) => a.segmentId.localeCompare(b.segmentId)),
    ).toEqual([
      { segmentId: 'lung-cu-cot-co', distM: 0 },
      { segmentId: 'lung-cu-ma-le', distM: segment(net, 'lung-cu-ma-le').lengthM },
      { segmentId: 'lung-cu-sa-phin', distM: segment(net, 'lung-cu-sa-phin').lengthM },
    ]);
  });

  it('12. ends the flagpole branch at a dead end within 300 m of the surveyed flagpole foot', () => {
    const net = network();
    const flagpole = segment(net, 'lung-cu-cot-co');
    expect(
      net.junctions
        .flatMap((j) => j.attachments)
        .filter((a) => a.segmentId === flagpole.id && a.distM === flagpole.lengthM),
    ).toEqual([]);
    expect(
      haversineDistance(flagpole.points.at(-1)!, { lat: 23.362535, lon: 105.316195 }),
    ).toBeLessThanOrEqual(300);
  });

  it('13. places the cot-co-lung-cu stop near the end of the flagpole branch and road', () => {
    const flagpole = segment(network(), 'lung-cu-cot-co');
    const stops = flagpole.stops.filter((stop) => stop.id === 'cot-co-lung-cu');
    expect(stops.length).toBe(1);
    expect(stops[0]!.distM).toBeGreaterThanOrEqual(flagpole.lengthM - 500);
    expect(stops[0]!.offsetM).toBeLessThanOrEqual(150);
  });

  it('14. keeps branch point gaps within 50.5 m, elevations in [50, 2000], and stop ids distinct from main', () => {
    const net = network();
    const mainStopIds = new Set(mainRoute.stops.map((stop) => stop.id));
    const violations: string[] = [];
    for (const branch of net.segments.filter((entry) => entry.id !== 'ha-giang')) {
      for (const [index, point] of branch.points.entries()) {
        if (point.elevM < 50 || point.elevM > 2000)
          violations.push(`${branch.id}[${index}]: elevation ${point.elevM}`);
        const previous = branch.points[index - 1];
        if (previous) {
          const gapM = Math.hypot(point.x - previous.x, point.y - previous.y);
          if (gapM > 50.5) violations.push(`${branch.id}[${index}]: gap ${gapM}`);
        }
      }
      for (const stop of branch.stops) {
        if (mainStopIds.has(stop.id)) violations.push(`${branch.id}: reused main stop ${stop.id}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('15. chooses the shorter of the main road and the Sa Phin–Ma Le detour between main turnoffs', () => {
    const net = network();
    const startM = mainJunctionDistance(net, 'lung-cu-sa-phin');
    const endM = mainJunctionDistance(net, 'lung-cu-ma-le');
    const mainDistanceM = Math.abs(endM - startM);
    const detourM = segment(net, 'lung-cu-sa-phin').lengthM + segment(net, 'lung-cu-ma-le').lengthM;
    expect(Math.abs(mainDistanceM - 12041)).toBeLessThanOrEqual(300);
    const a = { segmentId: 'ha-giang', distM: startM, dir: 1 as const };
    const b = { segmentId: 'ha-giang', distM: endM, dir: 1 as const };
    expect(networkDistanceM(net, a, b)).toBeCloseTo(Math.min(mainDistanceM, detourM), 5);
    expect(networkDistanceM(net, b, a)).toBeCloseTo(Math.min(mainDistanceM, detourM), 5);
  });
});
