import { describe, expect, it } from 'vitest';
import {
  createGuardRailLookup,
  initEventState,
  nextEvent,
  sampleRouteAt,
  STANDING,
} from '@phuot/shared';
import type { DifficultyId, SeasonId } from '@phuot/shared';
import {
  eventDefs,
  eventRatePerKm,
  haGiangGuardRails,
  haGiangNetwork,
  haGiangPois,
  haGiangRoadsideEvents,
} from './index.ts';

const SIX = ['corn-seller', 'tea-invite', 'photo-kids', 'cho-tet', 'mua-gat', 'banh-tam-giac-mach'];
const seeds = Array.from({ length: 60 }, (_, index) => index * 104_729 + 3);
const seasons = ['hoa-dao', 'he-lua-xanh', 'tam-giac-mach'] satisfies SeasonId[];
const levels = ['relaxed', 'phuot', 'real'] satisfies DifficultyId[];
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('events that wait beside the real road', () => {
  it('are exactly the six with people or things to stop for', () => {
    const roadside = eventDefs.filter((event) => event.roadside).map(({ id }) => id);
    expect(roadside.sort()).toEqual([...SIX].sort());
  });

  it('stand where there is room, away from shops, sights, junctions and rails', () => {
    const hasRail = createGuardRailLookup(haGiangGuardRails);
    const all = seeds.flatMap((seed) =>
      haGiangRoadsideEvents({ seed, seasonId: 'lua-chin', difficultyId: 'real' }),
    );
    const spots = [...new Map(all.map((spot) => [`${spot.id}:${spot.side}`, spot])).values()];
    expect(spots.length).toBeGreaterThan(200);
    for (const { segmentId, distM, side } of spots) {
      const where = `${segmentId}@${distM}`;
      const road = haGiangNetwork.segments.find(({ id }) => id === segmentId)!;
      const clearOf = (others: number[], metres: number) => {
        for (const other of others) expect(Math.abs(other - distM), where).toBeGreaterThan(metres);
      };
      clearOf([0, road.lengthM], 150);
      clearOf(
        haGiangNetwork.junctions
          .flatMap(({ attachments }) => attachments)
          .filter((entry) => entry.segmentId === segmentId)
          .map((entry) => entry.distM),
        150,
      );
      // Beyond the reach of the buttons for stops (200 m) and shops (120 m), so one shows at a time.
      clearOf(
        road.stops.map((stop) => stop.distM),
        240,
      );
      clearOf(
        haGiangPois.pois
          .filter((poi) => (poi.segmentId ?? haGiangPois.routeId) === segmentId)
          .map((poi) => poi.distM),
        160,
      );
      for (const alongM of [-6, -3, 0, 3, 6])
        expect(hasRail(segmentId, distM + alongM, side), where).toBe(false);

      // On a hairpin the ground beside one bend can be the asphalt of the next.
      const here = sampleRouteAt(road.points, distM);
      const before = sampleRouteAt(road.points, distM - 1);
      const after = sampleRouteAt(road.points, distM + 1);
      const heading = Math.atan2(after.x - before.x, after.y - before.y);
      const x = here.x + Math.cos(heading) * STANDING.lateralM * side;
      const y = here.y - Math.sin(heading) * STANDING.lateralM * side;
      let nearestM = Infinity;
      for (const { points } of haGiangNetwork.segments)
        for (let i = 1; i < points.length; i++) {
          const [a, b] = [points[i - 1]!, points[i]!];
          if (Math.abs(a.x - x) > 200 || Math.abs(a.y - y) > 200) continue;
          const [dx, dy] = [b.x - a.x, b.y - a.y];
          const t = ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1);
          const along = Math.max(0, Math.min(1, t));
          nearestM = Math.min(nearestM, Math.hypot(x - a.x - along * dx, y - a.y - along * dy));
        }
      expect(nearestM, where).toBeGreaterThan(4.5);
    }
  }, 60_000);

  it.each(levels)(
    'are met about as often as they used to pop up, at level %s',
    (difficultyId) => {
      const before = eventDefs.map((event) => ({ ...event, roadside: undefined }));
      const clear = { raining: false, fog: false };
      const popped = (seed: number, seasonId: SeasonId, lengthM: number) => {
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
              seasonId,
            },
            before,
            eventRatePerKm[difficultyId],
          );
          state = next.eventState;
          if (next.event && SIX.includes(next.event.id)) count++;
        }
        return count;
      };
      const lengthOf = (id: string) =>
        haGiangNetwork.segments.find((segment) => segment.id === id)!.lengthM;
      for (const ridden of [['ha-giang'], ['ha-giang', 'vong-du-gia']]) {
        const trips = seeds.flatMap((seed) => seasons.map((seasonId) => ({ seed, seasonId })));
        const lengthM = ridden.reduce((sum, id) => sum + lengthOf(id), 0);
        const old = mean(trips.map(({ seed, seasonId }) => popped(seed, seasonId, lengthM)));
        const now = mean(
          trips.map(
            (trip) =>
              haGiangRoadsideEvents({ ...trip, difficultyId }).filter(({ segmentId }) =>
                ridden.includes(segmentId),
              ).length,
          ),
        );
        expect(Math.abs(now / old - 1), `${ridden.join()}: ${old} -> ${now}`).toBeLessThan(0.15);
      }
    },
    60_000,
  );

  it('answers at once when asked again for the same trip', () => {
    const trip = { seed: 5, seasonId: 'hoa-dao', difficultyId: 'phuot' } as const;
    expect(haGiangRoadsideEvents(trip)).toBe(haGiangRoadsideEvents({ ...trip }));
  });
});
