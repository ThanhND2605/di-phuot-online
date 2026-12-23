import { describe, expect, it } from 'vitest';
import { createLocalProjection, projectOntoPolyline, zoneWeights } from '@phuot/shared';
import { haGiangNetwork } from './network.ts';
import { haGiangPois } from './pois.ts';
import { haGiangSoundZones } from './sound-zones.ts';

describe('Hà Giang sound zones', () => {
  it('uses unique IDs, real segments, bounded metres and 300–800 m fades', () => {
    expect(haGiangSoundZones.length).toBeGreaterThan(0);
    expect(new Set(haGiangSoundZones.map((zone) => zone.id)).size).toBe(haGiangSoundZones.length);
    for (const zone of haGiangSoundZones) {
      const segment = haGiangNetwork.segments.find((entry) => entry.id === zone.segmentId);
      if (segment === undefined) throw new Error(`Unknown segment for ${zone.id}`);
      expect(zone.fromM, zone.id).toBeGreaterThanOrEqual(0);
      expect(zone.toM, zone.id).toBeGreaterThan(zone.fromM);
      expect(zone.toM, zone.id).toBeLessThanOrEqual(segment.lengthM);
      expect(zone.fadeM, zone.id).toBeGreaterThanOrEqual(300);
      expect(zone.fadeM, zone.id).toBeLessThanOrEqual(800);
    }
  });

  it.each([
    ['tp-ha-giang', 'village'],
    ['yen-minh', 'village'],
    ['dinh-thu-ho-vuong', 'village'],
    ['cot-co-lung-cu', 'village'],
    ['pho-co-dong-van', 'village'],
    ['meo-vac', 'village'],
    ['du-gia', 'village'],
    ['ma-pi-leng', 'pass'],
    ['cong-troi-quan-ba', 'pass'],
    ['doc-tham-ma', 'pass'],
    ['doc-bac-sum', 'pass'],
  ] as const)('has full %s ambience of kind %s at its network stop', (id, kind) => {
    const segment = haGiangNetwork.segments.find((entry) =>
      entry.stops.some((stop) => stop.id === id),
    );
    const stop = segment!.stops.find((entry) => entry.id === id)!;
    expect(zoneWeights(haGiangSoundZones, segment!.id, stop.distM)[kind]).toBe(1);
  });

  it('covers Quản Bạ town at its real lodging POI', () => {
    const poi = haGiangPois.pois.find((entry) => entry.id === 'lodging-node-3282237851')!;
    expect(
      zoneWeights(haGiangSoundZones, poi.segmentId ?? haGiangPois.routeId, poi.distM).village,
    ).toBe(1);
  });

  it.each(['re-sa-phin', 'nga-ba-meo-vac', 'nga-ba-ql34'])(
    'keeps village ambience on both sides of %s',
    (id) => {
      const junction = haGiangNetwork.junctions.find((entry) => entry.id === id)!;
      for (const attachment of junction.attachments) {
        expect(zoneWeights(haGiangSoundZones, attachment.segmentId, attachment.distM).village).toBe(
          1,
        );
      }
    },
  );

  it('covers the mapped Na Khê / Yên Minh pine forest using stored road metres', () => {
    const segment = haGiangNetwork.segments.find((entry) => entry.id === 'ha-giang')!;
    const projection = createLocalProjection(haGiangNetwork.origin);
    // Independent nearby map pin from tanitour.vn/rung-thong-yen-minh-na-khe/.
    const pin = projectOntoPolyline(
      segment.points,
      projection.toLocal({ lat: 23.1672751, lon: 105.0544567 }),
    );
    expect(pin.offset).toBeLessThan(100);
    const a = segment.points[pin.segmentIndex]!;
    const b = segment.points[pin.segmentIndex + 1]!;
    expect(
      zoneWeights(haGiangSoundZones, segment.id, a.distM + pin.t * (b.distM - a.distM)).forest,
    ).toBe(1);
  });

  it('has no village ambience halfway through the largest main-road POI gap', () => {
    const distances = haGiangPois.pois
      .filter((poi) => (poi.segmentId ?? haGiangPois.routeId) === 'ha-giang')
      .map((poi) => poi.distM)
      .sort((a, b) => a - b);
    const gaps = distances.slice(1).map((toM, index) => ({ fromM: distances[index]!, toM }));
    const gap = gaps.reduce((a, b) => (a.toM - a.fromM > b.toM - b.fromM ? a : b));
    // Dataset gap: 59,492.544…–79,319.8 m; midpoint 69,406.172… m,
    // between Quản Bạ and Na Khê. No settlement survey is implied by missing POIs.
    expect(gap.toM - gap.fromM).toBeGreaterThan(19_000);
    expect(zoneWeights(haGiangSoundZones, 'ha-giang', (gap.fromM + gap.toM) / 2).village).toBe(0);
  });

  it('fades each zone halfway then fully out, independently of overlapping kinds', () => {
    for (const zone of haGiangSoundZones) {
      for (const edge of [zone.fromM - zone.fadeM / 2, zone.toM + zone.fadeM / 2]) {
        expect(zoneWeights([zone], zone.segmentId, edge)[zone.kind]).toBeCloseTo(0.5);
      }
      expect(zoneWeights([zone], zone.segmentId, zone.toM + zone.fadeM)[zone.kind]).toBe(0);
    }
  });
});
