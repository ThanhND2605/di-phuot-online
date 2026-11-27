import { haGiangNetwork, haGiangPois, haGiangRoute } from '@phuot/content';
import { sampleRouteAt } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import { buildPoiMarkers } from './PoiMarkers';
import { TERRAIN_CARVE } from './terrain-config';

const markers = buildPoiMarkers(haGiangNetwork, haGiangRoute.id, haGiangPois.pois);

describe('POI marker segment placement', () => {
  it('places every loop POI beside its own polyline and legacy POIs on the main road', () => {
    const loopPois = haGiangPois.pois.filter((poi) => poi.segmentId === 'vong-du-gia');
    const legacyPois = haGiangPois.pois.filter((poi) => poi.segmentId === undefined);
    expect(loopPois.length).toBeGreaterThan(0);
    expect(legacyPois.length).toBeGreaterThan(0);
    for (const poi of [...loopPois, ...legacyPois]) {
      const expectedSegment = poi.segmentId ?? haGiangRoute.id;
      const marker = markers.find((entry) => entry.id === poi.id)!;
      const segment = haGiangNetwork.segments.find((entry) => entry.id === expectedSegment)!;
      const point = sampleRouteAt(segment.points, poi.distM);
      expect(marker.segmentId).toBe(expectedSegment);
      expect(marker.large).toBe(false);
      // Allow shoulder displacement and sign spacing in crowded clusters.
      expect(Math.hypot(marker.x - point.x, -marker.z - point.y)).toBeLessThanOrEqual(
        300 + TERRAIN_CARVE.halfWidthM + 2.1,
      );
    }
  });

  it('keeps exactly one marker per POI and one large marker per network stop', () => {
    const stops = haGiangNetwork.segments.flatMap((segment) => segment.stops);
    expect(markers).toHaveLength(haGiangPois.pois.length + stops.length);
    expect(
      markers
        .filter((marker) => !marker.large)
        .map((marker) => marker.id)
        .sort(),
    ).toEqual(haGiangPois.pois.map((poi) => poi.id).sort());
    expect(markers.filter((marker) => marker.large).map((marker) => marker.id)).toEqual(
      stops.map((stop) => stop.id),
    );
    expect(markers.filter((marker) => marker.large).map((marker) => marker.row)).toEqual(
      stops.map((_, index) => index + 1),
    );
  });
});
