import { expect, it } from 'vitest';
import { haGiangNetwork, LandmarkSchema, stopLandmarks } from './index';

it('defines exactly the seven G3a/G3b stops with original coordinates and network provenance', () => {
  expect(stopLandmarks.map((s) => s.id)).toEqual([
    'tp-ha-giang',
    'pho-co-dong-van',
    'meo-vac',
    'du-gia',
    'doc-bac-sum',
    'doc-tham-ma',
    'yen-minh',
  ]);
  for (const def of stopLandmarks) {
    const segment = haGiangNetwork.segments.find((s) => s.stops.some((stop) => stop.id === def.id));
    const stop = segment?.stops.find((s) => s.id === def.id);
    if (segment === undefined || stop === undefined) throw new Error(`Missing ${def.id}`);
    expect(LandmarkSchema.parse(def)).toEqual(def);
    expect(def.stopId).toBe(stop.id);
    expect([def.lat, def.lon]).toEqual([stop.lat, stop.lon]);
    expect(def.source).toBe(`packages/content/networks/ha-giang.json#${segment.id}/${stop.id}`);
    expect(def.exclusionM).toBeLessThanOrEqual(35);
  }
});
