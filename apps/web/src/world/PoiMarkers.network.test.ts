import { haGiangNetwork, haGiangPois, haGiangRoute } from '@phuot/content';
import { sampleRouteAt } from '@phuot/shared';
import type { NetPos } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import * as markers from './PoiMarkers';

const main = haGiangRoute.id;
const branch = 'lung-cu-cot-co';
const segment = (id: string) => haGiangNetwork.segments.find((s) => s.id === id)!;
const pointAt = (pos: NetPos) => sampleRouteAt(segment(pos.segmentId).points, pos.distM);
const build = () => markers.buildPoiMarkers(haGiangNetwork, main, haGiangPois.pois);
const activeAt = (pos: NetPos) => {
  const point = pointAt(pos);
  return build().filter((marker) => markers.isPoiMarkerActive(marker, pos, point));
};

describe('POI signs on the road network', () => {
  for (const distM of [30000, 100000]) {
    it(`preserves the legacy active set on the main road at ${distM} m`, () => {
      const mainPois = haGiangPois.pois.filter((p) => (p.segmentId ?? main) === main);
      const legacy = [...mainPois, ...haGiangRoute.stops]
        .filter((p) => Math.abs(p.distM - distM) <= 1500)
        .map((p) => p.id);
      expect(activeAt({ segmentId: main, distM, dir: 1 }).map((p) => p.id)).toEqual(legacy);
    });
  }

  it('shows the branch stop without distant main-road signs at the same local distance', () => {
    const pos: NetPos = { segmentId: branch, distM: 16000, dir: 1 };
    const point = pointAt(pos);
    const distantLegacy = build().filter(
      (p) =>
        p.segmentId === main &&
        Math.abs(p.distM - pos.distM) <= 1500 &&
        Math.hypot(p.x - point.x, -p.z - point.y) > 1500,
    );
    expect(distantLegacy.length).toBeGreaterThan(0);
    const active = activeAt(pos);
    expect(active.map((p) => p.id)).toContain('cot-co-lung-cu');
    expect(
      active
        .filter((p) => p.segmentId !== branch)
        .every((p) => Math.hypot(p.x - point.x, -p.z - point.y) <= 1500),
    ).toBe(true);
    for (const marker of distantLegacy) expect(active).not.toContainEqual(marker);
  });

  it('keeps main-road signs within XY range near the branch entrance', () => {
    const pos: NetPos = { segmentId: branch, distM: 50, dir: -1 };
    const point = pointAt(pos);
    const nearby = build().filter(
      (p) => p.segmentId === main && Math.hypot(p.x - point.x, -p.z - point.y) <= 1500,
    );
    expect(activeAt(pos).filter((p) => p.segmentId === main)).toEqual(nearby);
  });

  it('shows nearby main-road signs when entering the Sa Phin branch', () => {
    const pos: NetPos = { segmentId: 'lung-cu-sa-phin', distM: 50, dir: 1 };
    const point = pointAt(pos);
    const nearby = build().filter(
      (p) => p.segmentId === main && Math.hypot(p.x - point.x, -p.z - point.y) <= 1500,
    );
    expect(nearby.length).toBeGreaterThan(0);
    expect(activeAt(pos).filter((p) => p.segmentId === main)).toEqual(nearby);
  });

  it('does not show the distant branch endpoint near a main-road junction', () => {
    const attachment = haGiangNetwork.junctions
      .find(
        (j) =>
          j.attachments.some((a) => a.segmentId === main) &&
          j.attachments.some((a) => a.segmentId === 'lung-cu-sa-phin'),
      )!
      .attachments.find((a) => a.segmentId === main)!;
    expect(activeAt({ ...attachment, dir: 1 }).map((p) => p.id)).not.toContain('cot-co-lung-cu');
  });

  it('places the flagpole sign beside its own branch endpoint', () => {
    const marker = build().find((p) => p.id === 'cot-co-lung-cu')!;
    const point = sampleRouteAt(segment(branch).points, 16270);
    expect(marker.segmentId).toBe(branch);
    expect(Math.hypot(marker.x - point.x, -marker.z - point.y)).toBeLessThan(20);
    const wrongPoint = sampleRouteAt(segment(main).points, 16270);
    expect(Math.hypot(marker.x - wrongPoint.x, -marker.z - wrongPoint.y)).toBeGreaterThan(1500);
  });

  it('uses inclusive distance boundaries and ignores direction', () => {
    const marker = { segmentId: main, distM: 2000, x: 900, z: -1200 };
    const point = { x: 0, y: 0 };
    expect(markers.isPoiMarkerActive(marker, { segmentId: main, distM: 500, dir: -1 }, point)).toBe(
      true,
    );
    expect(markers.isPoiMarkerActive(marker, { segmentId: main, distM: 499, dir: 1 }, point)).toBe(
      false,
    );
    expect(markers.isPoiMarkerActive(marker, { segmentId: branch, distM: 0, dir: 1 }, point)).toBe(
      true,
    );
    expect(
      markers.isPoiMarkerActive(
        { ...marker, x: 901 },
        { segmentId: branch, distM: 0, dir: -1 },
        point,
      ),
    ).toBe(false);
  });
});
