import { describe, expect, it } from 'vitest';

import { haGiangPois } from './pois.ts';
import { haGiangRoute } from './routes.ts';

describe('haGiangPois', () => {
  it('parses the POI file and keeps every distance within the route', () => {
    expect(haGiangPois.pois.length).toBeGreaterThan(0);
    for (const poi of haGiangPois.pois) {
      expect(poi.distM).toBeGreaterThanOrEqual(0);
      expect(poi.distM).toBeLessThanOrEqual(haGiangRoute.lengthM);
    }
  });

  it('contains at least one POI of every kind', () => {
    for (const kind of ['fuel', 'food', 'lodging', 'repair'] as const) {
      expect(
        haGiangPois.pois.some((poi) => poi.kind === kind),
        `Missing POI kind: ${kind}`,
      ).toBe(true);
    }
  });

  it('has lodging within 1 km along the route of Đồng Văn', () => {
    const dongVan = haGiangRoute.stops.find(
      (stop) => stop.id === 'dong-van' || stop.kind === 'overnight',
    );
    if (dongVan === undefined) throw new Error('Missing Đồng Văn overnight stop');
    expect(
      haGiangPois.pois.some(
        (poi) => poi.kind === 'lodging' && Math.abs(poi.distM - dongVan.distM) <= 1_000,
      ),
      'Expected lodging within 1 km along the route of Đồng Văn',
    ).toBe(true);
  });
});
