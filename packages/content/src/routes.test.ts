import { describe, expect, it } from 'vitest';
import { haGiangRoute } from './index.ts';

describe('Ha Giang route', () => {
  it('has the expected identity, length, and attribution', () => {
    expect(haGiangRoute.id).toBe('ha-giang');
    expect(haGiangRoute.lengthM).toBeGreaterThanOrEqual(150_000);
    expect(haGiangRoute.lengthM).toBeLessThanOrEqual(190_000);
    expect(haGiangRoute.attribution).toContain('© OpenStreetMap contributors');
  });

  it('has a dense, smooth path with plausible elevations', () => {
    const { points } = haGiangRoute;
    expect(points.length).toBeGreaterThan(1000);

    // Collect offending indices and assert once: ~16k separate expect() calls overran 5 s on busy CI runners.
    // Negated range checks keep NaN failing, as the per-point matchers did.
    const badElevations: number[] = [];
    const longGaps: number[] = [];
    for (const [index, point] of points.entries()) {
      if (!(point.elevM >= 50 && point.elevM <= 2000)) badElevations.push(index);
      const previous = points[index - 1];
      if (previous && !(Math.hypot(point.x - previous.x, point.y - previous.y) <= 50.5))
        longGaps.push(index);
    }
    expect(badElevations).toEqual([]);
    expect(longGaps).toEqual([]);
  });

  it('has the nine stops in route order and near their intended positions', () => {
    expect(haGiangRoute.stops.map((stop) => stop.id)).toEqual([
      'tp-ha-giang',
      'doc-bac-sum',
      'cong-troi-quan-ba',
      'yen-minh',
      'doc-tham-ma',
      'dinh-thu-ho-vuong',
      'pho-co-dong-van',
      'ma-pi-leng',
      'meo-vac',
    ]);

    const first = haGiangRoute.stops[0];
    const last = haGiangRoute.stops.at(-1);
    expect(first?.kind).toBe('start');
    expect(first?.distM).toBeLessThan(1000);
    expect(last?.kind).toBe('finish');
    expect(last?.distM).toBeGreaterThan(haGiangRoute.lengthM - 1000);

    for (const stop of haGiangRoute.stops) {
      expect(stop.offsetM).toBeLessThan(500);
    }
  });
});
