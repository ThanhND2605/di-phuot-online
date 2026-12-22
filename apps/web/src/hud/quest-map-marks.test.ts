import { describe, expect, it } from 'vitest';
import { haGiangNetwork, haGiangRoute, haGiangPois, quests } from '@phuot/content';
import { poiSegmentId } from '@phuot/shared';
import { questCoordinates } from './quest-map-marks';
const data = { network: haGiangNetwork, route: haGiangRoute, pois: haGiangPois.pois };
describe('questCoordinates', () => {
  it('locates stops only on their segment', () => {
    const segment = data.network.segments[0]!;
    const stop = segment.stops[0]!;
    const place = { kind: 'stop' as const, segmentId: segment.id, id: stop.id };
    expect(questCoordinates(place, data)).toEqual([stop.lon, stop.lat]);
    expect(questCoordinates({ ...place, segmentId: 'missing' }, data)).toBeUndefined();
    expect(questCoordinates({ ...place, id: 'missing' }, data)).toBeUndefined();
  });
  it('locates POIs only on their segment', () => {
    const poi = data.pois[0]!;
    const place = { kind: 'poi' as const, segmentId: poiSegmentId(poi, data.route.id), id: poi.id };
    expect(questCoordinates(place, data)).toEqual([poi.lon, poi.lat]);
    expect(questCoordinates({ ...place, segmentId: 'missing' }, data)).toBeUndefined();
    expect(questCoordinates({ ...place, id: 'missing' }, data)).toBeUndefined();
  });
  it('locates every place in all twelve real quests', () => {
    expect(quests).toHaveLength(12);
    for (const quest of quests)
      for (const place of [
        quest.giver,
        ...quest.steps.map((step) => (step.type === 'deliver' ? step.to : step.at)),
      ]) {
        expect(questCoordinates(place, data), JSON.stringify(place)).toHaveLength(2);
      }
  });
});
