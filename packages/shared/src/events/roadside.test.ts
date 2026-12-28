import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { EventDef } from './schema.ts';
import { initEventState, nextEvent } from './scheduler.ts';
import {
  ROADSIDE_SNAP_M,
  roadsideEventSpots,
  roadsideSpotAhead,
  roadsideSpotNear,
} from './roadside.ts';
import type { RoadsideEventInput, RoadsideEventSpot } from './roadside.ts';

function def(id: string, extra: Partial<EventDef> = {}): EventDef {
  return {
    id,
    trigger: { kind: 'random' },
    weight: 1,
    maxPerTrip: 3,
    roadside: true,
    choices: [
      { id: 'visit', effects: [{ type: 'hydration', delta: 5 }] },
      { id: 'pass', effects: [] },
    ],
    ...extra,
  };
}
const corn = def('corn', { weight: 3 });
const tea = def('tea', { weight: 2 });
const tet = def('tet', { seasons: ['hoa-dao'] });
const goats = def('goats', { weight: 2, roadside: undefined });
const defs = [corn, tea, tet, goats];
const roads = [
  { id: 'main', lengthM: 165_000 },
  { id: 'loop', lengthM: 137_000 },
  { id: 'dead-end', lengthM: 16_000 },
];

function place(overrides: Partial<RoadsideEventInput> = {}): RoadsideEventSpot[] {
  return roadsideEventSpots({
    seed: 7,
    seasonId: 'hoa-dao',
    ratePerKm: 1 / 12,
    defs,
    roads,
    isFree: () => true,
    ...overrides,
  });
}
const seeds = Array.from({ length: 200 }, (_, index) => index * 7919 + 1);
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('roadsideEventSpots', () => {
  it('gives everybody with the same trip the same places, and another trip other places', () => {
    expect(place()).toEqual(place());
    expect(place().length).toBeGreaterThan(3);
    expect(place({ seed: 8 })).not.toEqual(place());
  });

  it('keeps every rule whatever the trip looks like', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.array(fc.integer({ min: 100, max: 90_000 }), { minLength: 1, maxLength: 5 }),
        fc.constantFrom(undefined, 'hoa-dao' as const, 'lua-chin' as const),
        fc.integer({ min: 0, max: 5 }),
        (seed, ratePerKm, lengths, seasonId, crowded) => {
          const isFree: RoadsideEventInput['isFree'] = (_road, distM, side) =>
            Math.floor(distM / 300) % 6 >= crowded || side === 1;
          const network = lengths.map((lengthM, index) => ({ id: `road-${index}`, lengthM }));
          const spots = place({ seed, ratePerKm, roads: network, seasonId, isFree });
          expect(new Set(spots.map(({ id }) => id)).size).toBe(spots.length);
          for (const spot of spots) {
            const road = network.find(({ id }) => id === spot.segmentId)!;
            expect(spot.distM).toBeGreaterThanOrEqual(0);
            expect(spot.distM).toBeLessThanOrEqual(road.lengthM);
            expect(isFree(spot.segmentId, spot.distM, spot.side)).toBe(true);
            // Saved among the used places, so it has to be a valid slug.
            expect(spot.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
            const event = defs.find(({ id }) => id === spot.eventId)!;
            expect(event.roadside).toBe(true);
            if (event.seasons) expect(event.seasons).toContain(seasonId);
          }
          for (const { id, maxPerTrip } of defs)
            expect(spots.filter(({ eventId }) => eventId === id).length).toBeLessThanOrEqual(
              maxPerTrip,
            );
        },
      ),
      { numRuns: 200 },
    );
  });

  it('leaves about five kilometres between two of them, also where one road follows another', () => {
    const startOf = (id: string) =>
      roads
        .slice(
          0,
          roads.findIndex((road) => road.id === id),
        )
        .reduce((m, r) => m + r.lengthM, 0);
    let pairs = 0;
    for (const seed of seeds) {
      const along = place({ seed, ratePerKm: 1 }).map((s) => startOf(s.segmentId) + s.distM);
      expect(along[0]).toBeGreaterThanOrEqual(5000 - ROADSIDE_SNAP_M);
      for (let i = 1; i < along.length; i++) {
        expect(along[i]! - along[i - 1]!).toBeGreaterThanOrEqual(5000 - 2 * ROADSIDE_SNAP_M);
        pairs++;
      }
    }
    expect(pairs).toBeGreaterThan(500);
    expect(ROADSIDE_SNAP_M).toBeLessThanOrEqual(600);
  });

  it.each([1 / 30, 1 / 18, 1 / 12])(
    'offers as many as used to pop up on the way at a rate of %f',
    (ratePerKm) => {
      const clear = { raining: false, fog: false };
      const popped = (seed: number, lengthM: number) => {
        // How it was: everything pops up, so nothing is marked as standing by the road.
        const before = defs.map((entry) => ({ ...entry, roadside: undefined }));
        let state = initEventState(seed);
        let count = 0;
        for (let distM = 0; distM < lengthM; distM += 100) {
          const next = nextEvent(
            state,
            {
              prevDistM: distM,
              nextDistM: distM + 100,
              weather: clear,
              prevWeather: clear,
              simEvents: [],
              fogZone: false,
              seasonId: 'hoa-dao',
            },
            before,
            ratePerKm,
          );
          state = next.eventState;
          if (next.event && next.event.id !== 'goats') count++;
        }
        return count;
      };
      for (const ridden of [['main'], ['main', 'loop']]) {
        const lengthM = roads
          .filter(({ id }) => ridden.includes(id))
          .reduce((sum, road) => sum + road.lengthM, 0);
        const before = mean(seeds.map((seed) => popped(seed, lengthM)));
        const now = mean(
          seeds.map(
            (seed) => place({ seed, ratePerKm }).filter((s) => ridden.includes(s.segmentId)).length,
          ),
        );
        expect(before).toBeGreaterThan(1.5);
        expect(Math.abs(now / before - 1)).toBeLessThan(0.12);
      }
    },
  );

  it('spends the limit of a trip on the roads named first', () => {
    const once = [def('corn', { maxPerTrip: 1 })];
    const [first, second] = roads as [(typeof roads)[0], (typeof roads)[0]];
    const where = (order: typeof roads) =>
      place({ defs: once, ratePerKm: 1, roads: order }).map(({ segmentId }) => segmentId);
    expect(where([first, second])).toEqual(['main']);
    expect(where([second, first])).toEqual(['loop']);
  });

  it('moves a little to find room, and takes the other side of the road when one is closed', () => {
    const open = seeds.flatMap((seed) => place({ seed }).map((spot) => ({ seed, ...spot })));
    expect(new Set(open.map(({ side }) => side))).toEqual(new Set([1, -1]));
    for (const seed of seeds.slice(0, 40)) {
      const before = place({ seed });
      const after = place({ seed, isFree: (_road, distM) => distM % 1000 > 400 });
      expect(after.map(({ eventId }) => eventId)).toEqual(before.map(({ eventId }) => eventId));
      for (const [index, spot] of after.entries()) {
        expect(spot.segmentId).toBe(before[index]!.segmentId);
        expect(Math.abs(spot.distM - before[index]!.distM)).toBeLessThanOrEqual(ROADSIDE_SNAP_M);
      }
      const right = place({ seed, isFree: (_road, _distM, side) => side === 1 });
      expect(right.map(({ side }) => side)).toEqual(before.map(() => 1));
      expect(right.map(({ distM }) => distM)).toEqual(before.map(({ distM }) => distM));
    }
  });

  it('drops a place without room nearby and changes nothing about the others', () => {
    for (const seed of seeds.slice(0, 40)) {
      const open = place({ seed });
      expect(place({ seed, isFree: (road) => road !== 'main' })).toEqual(
        open.filter(({ segmentId }) => segmentId !== 'main'),
      );
    }
    expect(place({ isFree: () => false })).toEqual([]);
  });

  it('places nothing without a road, without a chance or without an event of that kind', () => {
    expect(place({ roads: [] })).toEqual([]);
    expect(place({ ratePerKm: 0 })).toEqual([]);
    expect(place({ defs: [goats] })).toEqual([]);
  });
});

describe('finding a place from the bike', () => {
  const spot = (id: string, segmentId: string, distM: number): RoadsideEventSpot => ({
    id,
    segmentId,
    distM,
    eventId: 'corn',
    side: 1,
  });
  const spots = [spot('b', 'main', 1300), spot('a', 'main', 1000), spot('c', 'loop', 1050)];
  const at = (distM: number, dir: 1 | -1 = 1, segmentId = 'main') => ({ segmentId, distM, dir });

  it('looks ahead the way the bike rides, on its own road only', () => {
    expect(roadsideSpotAhead(spots, at(900), 500)?.id).toBe('a');
    expect(roadsideSpotAhead(spots, at(1100), 500)?.id).toBe('b');
    expect(roadsideSpotAhead(spots, at(1100, -1), 500)?.id).toBe('a');
    expect(roadsideSpotAhead(spots, at(1400), 500)).toBeUndefined();
    expect(roadsideSpotAhead(spots, at(900, -1), 500)).toBeUndefined();
    expect(roadsideSpotAhead(spots, at(1000, 1, 'loop'), 500)?.id).toBe('c');
  });

  it('counts both ends of the distance', () => {
    expect(roadsideSpotAhead(spots, at(1000), 500)?.id).toBe('a');
    expect(roadsideSpotAhead(spots, at(700), 300)?.id).toBe('a');
    expect(roadsideSpotAhead(spots, at(699), 300)).toBeUndefined();
    expect(roadsideSpotNear(spots, at(1030), 30)?.id).toBe('a');
    expect(roadsideSpotNear(spots, at(1031), 30)).toBeUndefined();
  });

  it('finds the nearest one around the bike, before or behind it', () => {
    expect(roadsideSpotNear(spots, at(1100), 400)?.id).toBe('a');
    expect(roadsideSpotNear(spots, at(1200), 400)?.id).toBe('b');
    expect(roadsideSpotNear(spots, at(1200, -1), 400)?.id).toBe('b');
  });

  it('skips the ones already visited', () => {
    expect(roadsideSpotAhead(spots, at(900), 500, ['a'])?.id).toBe('b');
    expect(roadsideSpotNear(spots, at(1000), 400, ['a'])?.id).toBe('b');
    expect(roadsideSpotNear(spots, at(1000), 400, ['a', 'b'])).toBeUndefined();
  });
});
