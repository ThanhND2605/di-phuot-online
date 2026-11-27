import { describe, expect, it } from 'vitest';
import {
  createLocalProjection,
  parseRoadNetwork,
  PoiFileSchema,
  type RoadNetwork,
} from '@phuot/shared';
import { buildNetworkPois, type OverpassElement } from './build-poi.ts';

const origin = { lat: 0, lon: 0 };
const projection = createLocalProjection(origin);
const generatedAt = '2026-11-27T00:00:00Z';
function network(): RoadNetwork {
  return parseRoadNetwork({
    schemaVersion: 1,
    id: 'test-network',
    name: 'Test network',
    origin,
    generatedAt,
    attribution: ['Synthetic POI acceptance data'],
    segments: [
      {
        id: 'main',
        name: 'Main',
        lengthM: 2000,
        stops: [],
        points: [point(0, 0, 0), point(2000, 0, 2000)],
      },
      {
        id: 'branch',
        name: 'Branch',
        lengthM: 2000,
        stops: [],
        points: [point(0, 0, 0), point(0, 2000, 2000)],
      },
    ],
    junctions: [
      {
        id: 'junction',
        attachments: [
          { segmentId: 'main', distM: 0 },
          { segmentId: 'branch', distM: 0 },
        ],
      },
    ],
  });
}
function point(x: number, y: number, distM: number) {
  return { ...projection.toLatLon({ x, y }), x, y, distM, elevM: 0 };
}
function element(id: number, x: number, y: number): OverpassElement {
  return { type: 'node', id, ...projection.toLatLon({ x, y }), tags: { amenity: 'fuel' } };
}

describe('buildNetworkPois acceptance', () => {
  it('assigns offset main = 50 m < branch = 200 m to main and omits the segmentId key', () => {
    const { pois } = buildNetworkPois([element(1, 200, 50)], network());
    expect(pois).toHaveLength(1);
    expect(pois[0]).not.toHaveProperty('segmentId');
    expect(pois[0]!.distM).toBeCloseTo(200, 7);
    expect(pois[0]!.offsetM).toBeCloseTo(50, 7);
  });

  it('assigns a POI only near branch at x = 20, y = 600 to branch distM = 600, offset = 20', () => {
    const { pois } = buildNetworkPois([element(1, 20, 600)], network());
    expect(pois).toHaveLength(1);
    expect(pois[0]).toMatchObject({ id: 'fuel-node-1', segmentId: 'branch' });
    expect(pois[0]!.distM).toBeCloseTo(600, 7);
    expect(pois[0]!.offsetM).toBeCloseTo(20, 7);
  });

  it('discards a POI whose offset from both segments is 500 m > 300 m', () => {
    expect(buildNetworkPois([element(1, 500, 500)], network()).pois).toEqual([]);
  });

  it('breaks equal 200 m offsets in favor of the first segment, main', () => {
    const { pois } = buildNetworkPois([element(1, 200, 200)], network());
    expect(pois).toHaveLength(1);
    expect(pois[0]).not.toHaveProperty('segmentId');
    expect(pois[0]!.distM).toBeCloseTo(200, 7);
  });

  it('orders all main POIs by distM then all branch POIs by distM even when branch distances are smaller', () => {
    const { pois } = buildNetworkPois(
      [element(4, 0, 700), element(2, 1500, 0), element(3, 0, 400), element(1, 1000, 0)],
      network(),
    );
    expect(pois.map((poi) => poi.id)).toEqual([
      'fuel-node-1',
      'fuel-node-2',
      'fuel-node-3',
      'fuel-node-4',
    ]);
    expect(pois.map((poi) => poi.segmentId ?? 'main')).toEqual([
      'main',
      'main',
      'branch',
      'branch',
    ]);
    pois.forEach((poi, index) => expect(poi.distM).toBeCloseTo([1000, 1500, 400, 700][index]!, 7));
  });

  it.each([
    {
      first: 400,
      last: 900,
      expected: 1.1,
      calculation: 'max(400 - 0, 900 - 400, 2000 - 900) / 1000 = 1.1 km',
    },
    {
      first: 1200,
      last: 1700,
      expected: 1.2,
      calculation: 'max(1200 - 0, 1700 - 1200, 2000 - 1700) / 1000 = 1.2 km',
    },
  ] as const)('includes both branch endpoints: $calculation', ({ first, last, expected }) => {
    const { gaps } = buildNetworkPois([element(1, 0, first), element(2, 0, last)], network());
    expect(gaps.branch!.fuel).toBeCloseTo(expected, 7);
    expect(gaps.branch!.food).toBe(2);
    expect(gaps.branch!.lodging).toBe(2);
    expect(gaps.branch!.repair).toBe(2);
    expect(gaps.main).toEqual({ fuel: 2, food: 2, lodging: 2, repair: 2 });
  });

  it('produces output that parses with PoiFileSchema including a reset of distM between segments', () => {
    const { pois } = buildNetworkPois([element(1, 1500, 0), element(2, 0, 400)], network());
    expect(pois).toHaveLength(2);
    const input = {
      schemaVersion: 1,
      routeId: 'main',
      generatedAt,
      attribution: ['Synthetic data'],
      pois,
    };
    expect(PoiFileSchema.parse(input)).toEqual(input);
  });
});
