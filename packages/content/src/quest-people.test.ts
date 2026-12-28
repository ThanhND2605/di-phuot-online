import { STANDING, sampleRouteAt } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import { haGiangNetwork } from './network.ts';
import { haGiangQuestSpots, questPeople } from './quest-people.ts';
import { quests } from './quests.ts';
import { haGiangRoadside } from './roadside.ts';

const SITES = { buildings: [], landmarks: [], signs: [] };

describe('people who hand out the Hà Giang quests', () => {
  it('everybody can be told apart by what they hold and by the colour of their coat', () => {
    expect(new Set(questPeople.map(({ holds }) => holds)).size).toBe(quests.length);
    expect(new Set(questPeople.map(({ coat }) => coat)).size).toBe(quests.length);
  });

  it('stand within sight of the stop their quest starts from', () => {
    const spots = haGiangQuestSpots(SITES);
    expect(spots.map(({ id }) => id)).toEqual(quests.map(({ id }) => id));
    for (const [i, { giver }] of quests.entries()) {
      const segment = haGiangNetwork.segments.find(({ id }) => id === giver.segmentId)!;
      const stop = segment.stops.find(({ id }) => id === giver.id)!;
      const spot = spots[i]!;
      expect(Math.abs(spot.distM - stop.distM)).toBeLessThanOrEqual(STANDING.reachM);
      const road = sampleRouteAt(segment.points, spot.distM);
      const awayM = Math.hypot(spot.x - road.x, spot.y - road.y);
      expect(awayM).toBeGreaterThan(STANDING.lateralM - 0.8);
      expect(awayM).toBeLessThan(STANDING.lateralM + 0.8);
    }
  });

  it('are never behind a kilometre stone or a marker post', () => {
    const { stones } = haGiangRoadside(SITES);
    for (const spot of haGiangQuestSpots(SITES))
      for (const stone of stones)
        expect(Math.hypot(stone.x - spot.x, stone.y - spot.y)).toBeGreaterThan(STANDING.radiusM);
  });
});
