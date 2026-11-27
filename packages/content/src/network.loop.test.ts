import { describe, expect, it } from 'vitest';
import {
  networkDistanceM,
  parseRoadNetwork,
  parseTerrainIndex,
  sampleRouteAt,
  type Junction,
  type NetworkSegment,
  type RoadNetwork,
  type RouteStop,
} from '@phuot/shared';
import raw from '../networks/ha-giang.json';
import rawTerrainIndex from '../terrain/ha-giang/index.json';

function segment(network: RoadNetwork, id: string): NetworkSegment {
  const found = network.segments.find((entry) => entry.id === id);
  if (!found) throw new Error(`Missing segment: ${id}`);
  return found;
}

function junction(network: RoadNetwork, id: string): Junction {
  const found = network.junctions.find((entry) => entry.id === id);
  if (!found) throw new Error(`Missing junction: ${id}`);
  return found;
}

function mainReturnDistance(network: RoadNetwork): number {
  const attachment = junction(network, 'nga-ba-ql34').attachments.find(
    (entry) => entry.segmentId === 'ha-giang',
  );
  if (!attachment) throw new Error('Missing main attachment at nga-ba-ql34');
  return attachment.distM;
}

function duGia(loop: NetworkSegment): RouteStop {
  const found = loop.stops.find((stop) => stop.id === 'du-gia');
  if (!found) throw new Error('Missing stop: du-gia');
  return found;
}

describe('Ha Giang Du Gia loop acceptance', () => {
  it('has vong-du-gia length within [133000, 142000] m around the surveyed 137350 m', () => {
    const loop = segment(parseRoadNetwork(raw), 'vong-du-gia');
    expect(loop.lengthM).toBeGreaterThanOrEqual(133000);
    expect(loop.lengthM).toBeLessThanOrEqual(142000);
  });

  it('attaches nga-ba-meo-vac at main.lengthM and loop d = 0', () => {
    const network = parseRoadNetwork(raw);
    const main = segment(network, 'ha-giang');
    expect(
      junction(network, 'nga-ba-meo-vac')
        .attachments.slice()
        .sort((a, b) => a.segmentId.localeCompare(b.segmentId)),
    ).toEqual([
      { segmentId: 'ha-giang', distM: main.lengthM },
      { segmentId: 'vong-du-gia', distM: 0 },
    ]);
  });

  it('attaches nga-ba-ql34 at loop.lengthM and main |d - 787.55| <= 50 m', () => {
    const network = parseRoadNetwork(raw);
    const loop = segment(network, 'vong-du-gia');
    const d = mainReturnDistance(network);
    expect(
      junction(network, 'nga-ba-ql34')
        .attachments.slice()
        .sort((a, b) => a.segmentId.localeCompare(b.segmentId)),
    ).toEqual([
      { segmentId: 'ha-giang', distM: d },
      { segmentId: 'vong-du-gia', distM: loop.lengthM },
    ]);
    expect(Math.abs(d - 787.55)).toBeLessThanOrEqual(50);
  });

  it('matches loop start x/y/elevation to main end with absolute error <= 0.01 m', () => {
    const network = parseRoadNetwork(raw);
    const mainEnd = segment(network, 'ha-giang').points.at(-1)!;
    const loopStart = segment(network, 'vong-du-gia').points[0]!;
    for (const field of ['x', 'y', 'elevM'] as const) {
      expect(Math.abs(loopStart[field] - mainEnd[field]), field).toBeLessThanOrEqual(0.01);
    }
  });

  it('places loop end within 1 m of main interpolated at its return attachment d', () => {
    const network = parseRoadNetwork(raw);
    const endpoint = segment(network, 'vong-du-gia').points.at(-1)!;
    const mainPoint = sampleRouteAt(
      segment(network, 'ha-giang').points,
      mainReturnDistance(network),
    );
    expect(
      Math.hypot(
        endpoint.x - mainPoint.x,
        endpoint.y - mainPoint.y,
        endpoint.elevM - mainPoint.elevM,
      ),
    ).toBeLessThanOrEqual(1);
  });

  it('has a unique Du Gia checkin at [67000, 72500] m from Meo Vac with |offsetM| <= 150 m', () => {
    const network = parseRoadNetwork(raw);
    const stop = duGia(segment(network, 'vong-du-gia'));
    expect(stop.name).toBe('Du Già');
    expect(stop.kind).toBe('checkin');
    expect(stop.distM).toBeGreaterThanOrEqual(67000);
    expect(stop.distM).toBeLessThanOrEqual(72500);
    expect(Math.abs(stop.offsetM)).toBeLessThanOrEqual(150);
    expect(
      network.segments.flatMap((entry) => entry.stops).filter((entry) => entry.id === 'du-gia'),
    ).toHaveLength(1);
  });

  it('keeps every loop point gap <= 50.5 m and elevation within [50, 2000] m', () => {
    const loop = segment(parseRoadNetwork(raw), 'vong-du-gia');
    const violations: string[] = [];
    for (const [index, point] of loop.points.entries()) {
      if (point.elevM < 50 || point.elevM > 2000)
        violations.push(`${loop.id}[${index}]: elevation ${point.elevM}`);
      const previous = loop.points[index - 1];
      if (previous) {
        const gapM = Math.hypot(point.x - previous.x, point.y - previous.y);
        if (gapM > 50.5) violations.push(`${loop.id}[${index}]: gap ${gapM}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('takes the reverse loop from main d = 0 to Du Gia: d + (loop.lengthM - stop.distM), error <= 5 m', () => {
    const network = parseRoadNetwork(raw);
    const main = segment(network, 'ha-giang');
    const loop = segment(network, 'vong-du-gia');
    const stop = duGia(loop);
    const expectedM = mainReturnDistance(network) + (loop.lengthM - stop.distM);
    expect(expectedM).toBeLessThan(main.lengthM + stop.distM);
    const actualM = networkDistanceM(
      network,
      { segmentId: 'ha-giang', distM: 0, dir: 1 },
      { segmentId: 'vong-du-gia', distM: stop.distM, dir: 1 },
    );
    expect(Math.abs(actualM - expectedM)).toBeLessThanOrEqual(5);
  });

  it('covers loop samples every 1000 m and the endpoint in terrain blocks floor(floor(x/512)/4)', () => {
    const loop = segment(parseRoadNetwork(raw), 'vong-du-gia');
    const blocks = new Set(parseTerrainIndex(rawTerrainIndex).blocks);
    const distances: number[] = [];
    for (let d = 0; d < loop.lengthM; d += 1000) distances.push(d);
    distances.push(loop.lengthM);
    const violations: string[] = [];
    for (const d of distances) {
      const point = sampleRouteAt(loop.points, d);
      // Match network-world.test.ts: floor at both levels for negative coordinates.
      const bx = Math.floor(Math.floor(point.x / 512) / 4);
      const by = Math.floor(Math.floor(point.y / 512) / 4);
      const key = `b_${bx}_${by}`;
      if (!blocks.has(key)) violations.push(`${loop.id} at ${d} m: missing ${key}`);
    }
    expect(violations).toEqual([]);
  });
});
