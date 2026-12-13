import { describe, expect, it } from 'vitest';
import { upcomingPoiOn, type NetPos } from '../index.ts';

const pos: NetPos = { segmentId: 'road', distM: 500, dir: 1 };
const poi = (id: string, distM: number) => ({ id, distM, offsetM: 0, segmentId: 'road' });

describe('upcoming POI direction', () => {
  it('keeps forward travel behavior', () => {
    const result = upcomingPoiOn([poi('near', 550), poi('far', 600)], pos, 'main');
    expect(result?.id).toBe('near');
    expect(result!.distM - pos.distM).toBeGreaterThan(0);
  });

  it('selects the nearest POI ahead while traveling in reverse', () => {
    const reverse = { ...pos, dir: -1 as const };
    const result = upcomingPoiOn(
      [poi('behind', 550), poi('far', 400), poi('near', 450)],
      reverse,
      'main',
    );
    expect(result?.id).toBe('near');
    expect((result!.distM - reverse.distM) * reverse.dir).toBeGreaterThan(0);
  });

  it('returns no POI when none lies ahead in the travel direction', () => {
    const reverse = { ...pos, dir: -1 as const };
    expect(upcomingPoiOn([poi('behind', 550)], reverse, 'main')).toBeUndefined();
  });
});
