import { describe, expect, it } from 'vitest';
import { createLocalProjection, projectOntoPolyline } from '@phuot/shared';
import { haGiangNetwork } from './network.ts';
import { haGiangPois } from './pois.ts';

const mainSegmentId = haGiangPois.routeId;
const loopId = 'vong-du-gia';

describe('haGiangPois network acceptance', () => {
  it('references an existing network segment for every POI, with routeId as the legacy default', () => {
    const segmentIds = new Set(haGiangNetwork.segments.map((segment) => segment.id));
    expect(haGiangPois.pois.length).toBeGreaterThan(0);
    for (const poi of haGiangPois.pois) {
      expect(segmentIds.has(poi.segmentId ?? mainSegmentId), poi.id).toBe(true);
    }
  });

  it('keeps every POI within 300 m of its own segment, recomputed from lat/lon', () => {
    const projection = createLocalProjection(haGiangNetwork.origin);
    expect(haGiangPois.pois.length).toBeGreaterThan(0);
    for (const poi of haGiangPois.pois) {
      const segment = haGiangNetwork.segments.find(
        (entry) => entry.id === (poi.segmentId ?? mainSegmentId),
      );
      if (!segment) throw new Error(`Unknown POI segment: ${poi.id}`);
      const actual = projectOntoPolyline(segment.points, projection.toLocal(poi));
      expect(actual.offset, poi.id).toBeLessThanOrEqual(300);
      expect(poi.distM, poi.id).toBeGreaterThanOrEqual(0);
      expect(poi.distM, poi.id).toBeLessThanOrEqual(segment.lengthM);
    }
  });

  it.each([
    ['fuel', 5],
    ['food', 10],
    ['lodging', 5],
  ] as const)('counts loop POIs of kind %s against minimum %s', (kind, minimum) => {
    expect(
      haGiangPois.pois.filter((poi) => poi.segmentId === loopId && poi.kind === kind).length,
    ).toBeGreaterThanOrEqual(minimum);
  });

  it('limits loop fuel gaps, including both endpoints, to 40 km', () => {
    const loop = haGiangNetwork.segments.find((segment) => segment.id === loopId);
    if (!loop) throw new Error('Missing vong-du-gia segment');
    const distances = [
      0,
      ...haGiangPois.pois
        .filter((poi) => poi.segmentId === loopId && poi.kind === 'fuel')
        .map((poi) => poi.distM)
        .sort((a, b) => a - b),
      loop.lengthM,
    ];
    const gaps = distances.slice(1).map((distance, index) => distance - distances[index]!);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(40_000);
  });

  it('preserves at least 172 - 3 = 169 main POIs without segmentId (baseline counted before writing this test)', () => {
    expect(
      haGiangPois.pois.filter((poi) => poi.segmentId === undefined).length,
    ).toBeGreaterThanOrEqual(169);
  });
});
