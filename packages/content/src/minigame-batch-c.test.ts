import { SEASON_IDS, initEventState, nextEvent, type SeasonId } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import * as content from './index.ts';

const { allKeepsakes, eventDefs, haGiangNetwork, keepsakes, miniGameKeepsakes, quests } = content;

// Khai báo theo hợp đồng để file vẫn qua typecheck khi index chưa xuất các hằng này.
interface BatchCPlaces {
  readonly HERD_EVENT_ID: string;
  readonly HERD_KEEPSAKE_ID: string;
  readonly BOAT_PLACE_ID: string;
}
const places = content as typeof content & BatchCPlaces;

const HERD = 'dan-de-qua-duong';
const FLOOD_SEASON: SeasonId = 'nuoc-do';
const herdSeasons = SEASON_IDS.filter((id) => id !== FLOOD_SEASON);

describe('goat herd event', () => {
  it('is defined once with exactly the contracted choices', () => {
    expect(places.HERD_EVENT_ID).toBe(HERD);
    const found = eventDefs.filter((event) => event.id === HERD);
    expect(found).toHaveLength(1);
    expect({ ...found[0], seasons: [...(found[0]?.seasons ?? [])].sort() }).toEqual({
      id: HERD,
      trigger: { kind: 'random' },
      weight: 2,
      maxPerTrip: 2,
      seasons: [...herdSeasons].sort(),
      choices: [
        { id: 'cho', effects: [{ type: 'wait', minutes: 10, activity: 'resting' }] },
        {
          id: 'dat-xe',
          effects: [
            { type: 'wait', minutes: 5, activity: 'idle' },
            { type: 'stamina', delta: -5 },
          ],
        },
      ],
    });
  });

  it('meets the rider at most twice a trip, and never beside the buffalo season', () => {
    const clear = { raining: false, fog: false };
    const highest = Object.fromEntries(
      SEASON_IDS.map((seasonId) => {
        let most = 0;
        for (let seed = 1; seed <= 40; seed += 1) {
          let eventState = initEventState(seed);
          let met = 0;
          for (let step = 0; step < 40; step += 1) {
            // Mỗi bước 6 km với tỉ lệ 1 để lần nào cũng có sự kiện, trừ khi hết sự kiện hợp lệ.
            const result = nextEvent(
              eventState,
              {
                prevDistM: step * 6000,
                nextDistM: (step + 1) * 6000,
                weather: clear,
                prevWeather: clear,
                simEvents: [],
                fogZone: false,
                seasonId,
              },
              eventDefs,
              1,
            );
            eventState = result.eventState;
            if (result.event?.id === HERD) met += 1;
          }
          most = Math.max(most, met);
        }
        return [seasonId, most];
      }),
    );
    expect(highest).toEqual({
      ...Object.fromEntries(herdSeasons.map((id) => [id, 2])),
      [FLOOD_SEASON]: 0,
    });
  });
});

describe('goat bell keepsake', () => {
  it('is a bag charm in the mini game list and in the full catalog, not a quest reward', () => {
    expect(places.HERD_KEEPSAKE_ID).toBe('chuong-de');
    const bell = { id: 'chuong-de', kind: 'bag-charm' };
    expect(miniGameKeepsakes.filter((entry) => entry.id === bell.id)).toEqual([bell]);
    expect(allKeepsakes.filter((entry) => entry.id === bell.id)).toEqual([bell]);
    expect(keepsakes.map((entry) => entry.id)).not.toContain(bell.id);
  });
});

describe('boat place', () => {
  it('is the one Ma Pi Leng stop, where the boat quests also happen', () => {
    expect(places.BOAT_PLACE_ID).toBe('ma-pi-leng');
    const stops = haGiangNetwork.segments.flatMap((segment) => segment.stops);
    expect(stops.filter((stop) => stop.id === places.BOAT_PLACE_ID)).toHaveLength(1);
    const boatPlaces = quests.flatMap((quest) =>
      quest.steps.flatMap((step) =>
        step.type === 'do' && step.action === 'boat' ? [step.at.id] : [],
      ),
    );
    expect(boatPlaces.length).toBeGreaterThan(0);
    expect(new Set(boatPlaces)).toEqual(new Set([places.BOAT_PLACE_ID]));
  });
});
