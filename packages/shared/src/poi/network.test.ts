import { describe, expect, it } from 'vitest';
import { nearestPoiOn, poiSegmentId, upcomingPoiOn, type NetPos, type Poi } from '../index.ts';

function poi(id: string, distM: number, segmentId?: string, offsetM = 0): Poi {
  return {
    id,
    osmId: 'node/1',
    kind: 'fuel',
    name: '',
    lat: 23,
    lon: 105,
    distM,
    offsetM,
    ...(segmentId === undefined ? {} : { segmentId }),
  };
}
const pos: NetPos = { segmentId: 'branch', distM: 1000, dir: 1 };

describe('POI network lookup acceptance', () => {
  it('resolves a missing segmentId to main and preserves an explicit segmentId', () => {
    expect(poiSegmentId(poi('legacy', 100), 'main')).toBe('main');
    expect(poiSegmentId(poi('branch-poi', 100, 'branch'), 'main')).toBe('branch');
  });

  it.each([1, -1] as const)(
    'nearestPoiOn ignores another segment at identical distM for dir %s',
    (dir) => {
      const local = poi('local', 1020, 'branch');
      expect(nearestPoiOn([poi('other', 1000, 'main'), local], { ...pos, dir }, 'main')).toEqual(
        local,
      );
    },
  );

  it('nearestPoiOn treats missing segmentId as main, never as the current branch', () => {
    const legacy = poi('legacy', 1000);
    expect(nearestPoiOn([legacy], { ...pos, segmentId: 'main' }, 'main')).toEqual(legacy);
    expect(nearestPoiOn([legacy], pos, 'main')).toBeUndefined();
  });

  it('nearestPoiOn defaults to 80 m: includes 1080 - 1000 = 80, excludes 1081 - 1000 = 81', () => {
    const edge = poi('edge', 1080, 'branch');
    expect(nearestPoiOn([edge], pos, 'main')).toEqual(edge);
    expect(nearestPoiOn([poi('outside', 1081, 'branch')], pos, 'main')).toBeUndefined();
  });

  it('nearestPoiOn uses the custom radius and resolves equal along-distance by smaller offset', () => {
    const closer = poi('closer', 1100, 'branch', 10);
    expect(nearestPoiOn([poi('wide', 900, 'branch', 20), closer], pos, 'main', 100)).toEqual(
      closer,
    );
    expect(nearestPoiOn([closer], pos, 'main', 99)).toBeUndefined();
  });

  it('upcomingPoiOn dir +1 selects 1100 - 1000 = 100 ahead and ignores 900 - 1000 = -100', () => {
    const ahead = poi('ahead', 1100, 'branch');
    expect(upcomingPoiOn([poi('behind', 900, 'branch'), ahead], pos, 'main')).toEqual(ahead);
  });

  it('upcomingPoiOn dir -1 selects 1000 - 900 = 100 ahead and ignores 1000 - 1100 = -100', () => {
    const ahead = poi('ahead', 900, 'branch');
    expect(
      upcomingPoiOn([poi('behind', 1100, 'branch'), ahead], { ...pos, dir: -1 }, 'main'),
    ).toEqual(ahead);
  });

  it.each([1, -1] as const)(
    'upcomingPoiOn dir %s excludes another segment, the current position, and beyond lookahead',
    (dir) => {
      expect(
        upcomingPoiOn(
          [
            poi('other', 1000 + dir * 10, 'main'),
            poi('here', 1000, 'branch'),
            poi('outside', 1000 + dir * 101, 'branch'),
          ],
          { ...pos, dir },
          'main',
          100,
        ),
      ).toBeUndefined();
    },
  );

  it.each([1, -1] as const)(
    'upcomingPoiOn dir %s chooses 50 m before 200 m regardless of input order',
    (dir) => {
      const near = poi('near', 1000 + dir * 50, 'branch');
      expect(
        upcomingPoiOn([poi('far', 1000 + dir * 200, 'branch'), near], { ...pos, dir }, 'main'),
      ).toEqual(near);
    },
  );

  it.each([1, -1] as const)(
    'upcomingPoiOn dir %s defaults to 300 m inclusive and breaks distance ties by offset',
    (dir) => {
      const edge = poi('edge', 1000 + dir * 300, 'branch', 5);
      expect(
        upcomingPoiOn([poi('wide', edge.distM, 'branch', 20), edge], { ...pos, dir }, 'main'),
      ).toEqual(edge);
      expect(
        upcomingPoiOn([poi('outside', 1000 + dir * 301, 'branch')], { ...pos, dir }, 'main'),
      ).toBeUndefined();
    },
  );

  it('upcomingPoiOn includes legacy POIs only on main', () => {
    const legacy = poi('legacy', 1100);
    expect(upcomingPoiOn([legacy], { ...pos, segmentId: 'main' }, 'main')).toEqual(legacy);
    expect(upcomingPoiOn([legacy], pos, 'main')).toBeUndefined();
  });
});
