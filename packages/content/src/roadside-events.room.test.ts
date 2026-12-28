import { roadsideEventSpots, SEASON_IDS } from '@phuot/shared';
import { expect, it } from 'vitest';
import { eventDefs, eventRatePerKm, haGiangNetwork, haGiangRoadsideEvents } from './index.ts';

const FIRST = ['ha-giang', 'vong-du-gia'];
const roads = [
  ...FIRST.map((id) => haGiangNetwork.segments.find((segment) => segment.id === id)!),
  ...haGiangNetwork.segments.filter(({ id }) => !FIRST.includes(id)),
];

it('finds room for nearly everything the rule brings, along the loop before the side roads', () => {
  let brought = 0;
  let placed = 0;
  for (const seasonId of SEASON_IDS)
    for (let seed = 1; seed <= 40; seed++) {
      const open = roadsideEventSpots({
        seed,
        seasonId,
        ratePerKm: eventRatePerKm.phuot,
        defs: eventDefs,
        roads,
        isFree: () => true,
      });
      const spots = haGiangRoadsideEvents({ seed, seasonId, difficultyId: 'phuot' });
      brought += open.length;
      placed += spots.length;
      // Taking away what found no room leaves the same events on the same roads.
      let next = 0;
      for (const { eventId, segmentId } of open)
        if (spots[next]?.eventId === eventId && spots[next]?.segmentId === segmentId) next++;
      expect(next, `${seasonId} ${seed}`).toBe(spots.length);
    }
  expect(brought).toBeGreaterThan(1000);
  expect(placed / brought).toBeGreaterThan(0.95);
});

it('gives the same places again after many other trips', () => {
  const trip = { seed: 5, seasonId: 'lua-chin', difficultyId: 'real' } as const;
  const before = haGiangRoadsideEvents(trip);
  for (let seed = 100; seed < 120; seed++) haGiangRoadsideEvents({ ...trip, seed });
  expect(haGiangRoadsideEvents(trip)).toEqual(before);
});
