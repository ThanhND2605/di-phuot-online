import { describe, expect, it } from 'vitest';
import {
  acceptQuest,
  applyQuestEvent,
  createQuestLog,
  networkDistanceM,
  poiSegmentId,
  tripProgressM,
  type QuestPlace,
  type NetPos,
  type QuestEvent,
} from '@phuot/shared';
import {
  quests,
  keepsakes,
  haGiangNetwork,
  haGiangPois,
  economy,
  photoOptions,
  seasons,
  packLimits,
  haGiangTrip,
} from '@phuot/content';

function resolve(place: QuestPlace): NetPos {
  const segment = haGiangNetwork.segments.find((entry) => entry.id === place.segmentId);
  if (!segment) throw new Error(`Missing segment ${place.segmentId}`);
  const site =
    place.kind === 'stop' ? segment.stops.find((entry) => entry.id === place.id) : findPoi(place);
  if (!site) throw new Error(`Missing stop ${place.id}`);
  return { segmentId: place.segmentId, distM: site.distM, dir: 1 };
}
function findPoi(place: QuestPlace) {
  const poi = haGiangPois.pois.find(
    (entry) =>
      entry.id === place.id && poiSegmentId(entry, haGiangTrip.mainSegmentId) === place.segmentId,
  );
  if (!poi) throw new Error(`Missing POI ${place.id}`);
  return poi;
}

describe('quest content on the real network', () => {
  it('preserves the twelve ordered ids', () => {
    expect(quests.map((quest) => quest.id)).toEqual([
      'thu-len-cao-nguyen',
      'mat-ong-dau-mua',
      'nui-doi-cho-ba',
      'cuon-vo-cho-lop-hoc',
      'chin-khuc-cua',
      'soi-lanh-det-do',
      'bat-chao-dem-pho-co',
      'la-co-tren-dinh',
      'loi-nhan-ben-song',
      'hoang-hon-ma-pi-leng',
      'nguoi-trong-tam-anh-cu',
      'hat-giong-tam-giac-mach',
    ]);
  });
  for (const quest of quests) {
    it(`${quest.id}: reachable, forward and playable to its reward`, () => {
      let previous = resolve(quest.giver);
      for (const id of quest.seasonIds ?? [])
        expect(seasons.map((season) => season.id)).toContain(id);
      const seasonId = quest.seasonIds?.[0] ?? seasons[0]?.id;
      if (!seasonId) throw new Error('Missing season');
      const context = {
        quests,
        place: quest.giver,
        seasonId,
        pack: { volumeL: 0, weightKg: 0 },
        limits: packLimits,
        riders: 1 as const,
      };
      const accepted = acceptQuest(createQuestLog(), quest, context);
      if (!accepted.ok) throw new Error(`${quest.id}: ${accepted.reason}`);
      let log = accepted.log;
      const rewards = [];
      const tandem = acceptQuest(createQuestLog(), quest, { ...context, riders: 2 });
      if (quest.id === 'cuon-vo-cho-lop-hoc')
        expect(tandem).toEqual({ ok: false, reason: 'overRackSlots' });
      else expect(tandem.ok).toBe(true);
      for (const step of quest.steps) {
        const place = step.type === 'deliver' ? step.to : step.at;
        const position = resolve(place);
        expect(Number.isFinite(networkDistanceM(haGiangNetwork, previous, position))).toBe(true);
        expect(tripProgressM(haGiangNetwork, haGiangTrip, position)).toBeGreaterThanOrEqual(
          tripProgressM(haGiangNetwork, haGiangTrip, previous),
        );
        previous = position;
        if ((step.type === 'deliver' || step.type === 'visit') && place.kind === 'poi')
          expect(findPoi(place).name).toBe('');
        if (step.type === 'photo' && step.poseId)
          expect(photoOptions.poses.map((pose) => pose.id)).toContain(step.poseId);
        if (step.type === 'do') {
          if (step.action === 'boat')
            expect(place).toEqual({ kind: 'stop', segmentId: 'ha-giang', id: 'ma-pi-leng' });
          if (step.action === 'rest') expect(place.kind).toBe('stop');
          if (step.action === 'eat' || step.action === 'sleep') {
            expect(place.kind).toBe('poi');
            expect(findPoi(place).kind).toBe(step.action === 'eat' ? 'food' : 'lodging');
          }
          if (step.action === 'eat')
            expect(economy.meals.map((meal) => meal.id)).toContain(step.mealId);
        }
        const window = 'window' in step ? step.window : undefined;
        if (window) {
          expect(window.fromMin).toBeGreaterThanOrEqual(0);
          expect(window.toMin).toBeLessThan(1440);
          expect((window.toMin - window.fromMin + 1440) % 1440).toBeGreaterThanOrEqual(60);
        }
        const poseId = photoOptions.poses[0]?.id;
        if (!poseId) throw new Error('Missing pose');
        const event: QuestEvent =
          step.type === 'photo'
            ? { type: 'photo', place, poseId: step.poseId ?? poseId }
            : step.type === 'do'
              ? {
                  type: 'do',
                  place,
                  action: step.action,
                  ...(step.mealId ? { mealId: step.mealId } : {}),
                }
              : { type: 'talk', place };
        const result = applyQuestEvent(log, event, {
          quests,
          clockMin: window?.fromMin ?? 720,
          ownedKeepsakeIds: [],
        });
        expect(result.completed).toEqual([{ questId: quest.id, stepId: step.id }]);
        rewards.push(...result.rewards);
        log = result.log;
      }
      expect(log).toEqual({ active: [], doneIds: [quest.id] });
      expect(rewards).toEqual([
        { questId: quest.id, moneyVnd: quest.rewardVnd, keepsakeIds: quest.keepsakeIds },
      ]);
    });
  }
  it('awards every keepsake once and covers both long stretches', () => {
    expect(keepsakes).toHaveLength(9);
    const awarded = quests.flatMap((quest) => quest.keepsakeIds);
    expect(awarded.slice().sort()).toEqual(keepsakes.map((entry) => entry.id).sort());
    const places = quests
      .flatMap((quest) => [
        quest.giver,
        ...quest.steps.map((step) => (step.type === 'deliver' ? step.to : step.at)),
      ])
      .map(resolve);
    for (const [segmentId, from, to] of [
      ['ha-giang', 50000, 95000],
      ['vong-du-gia', 5000, 65000],
    ] as const)
      expect(
        places.some(
          (place) => place.segmentId === segmentId && place.distM >= from && place.distM <= to,
        ),
      ).toBe(true);
  });
});
