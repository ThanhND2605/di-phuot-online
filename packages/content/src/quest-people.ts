import { createGuardRailLookup, parseQuestPeople, standingSpots } from '@phuot/shared';
import type { QuestPerson, StandingSpot } from '@phuot/shared';
import { haGiangGuardRails } from './guardrails.ts';
import type { HaGiangSites } from './life.ts';
import { haGiangNetwork } from './network.ts';
import { quests } from './quests.ts';

/** Trang phục theo nghề và tuổi. Không suy ra dân tộc từ tên người. */
export const questPeople: readonly QuestPerson[] = parseQuestPeople(
  [
    {
      questId: 'thu-len-cao-nguyen',
      female: false,
      coat: '#f0b232',
      trousers: '#34406e',
      hair: 'crew',
      headwear: { kind: 'cap', paint: '#34406e' },
      holds: 'letter',
    },
    {
      questId: 'mat-ong-dau-mua',
      female: true,
      coat: '#5b9c78',
      trousers: '#6a5670',
      hair: 'long',
      headwear: { kind: 'straw-hat', paint: '#e4573d' },
      holds: 'honey',
    },
    {
      questId: 'nui-doi-cho-ba',
      female: true,
      older: true,
      coat: '#8a6bb0',
      trousers: '#4a4f6b',
      headwear: { kind: 'headscarf', paint: '#e9a23b' },
      holds: 'cane',
    },
    {
      questId: 'cuon-vo-cho-lop-hoc',
      female: false,
      glasses: true,
      coat: '#dce6f5',
      trousers: '#3f4a72',
      hair: 'side-part',
      holds: 'books',
    },
    {
      questId: 'chin-khuc-cua',
      female: false,
      coat: '#f07f6c',
      trousers: '#5b78b8',
      hair: 'bob',
      headwear: { kind: 'beret', paint: '#c8385a' },
      holds: 'sketchbook',
    },
    {
      questId: 'soi-lanh-det-do',
      female: true,
      coat: '#c4527a',
      trousers: '#3f4a72',
      hair: 'ponytail',
      holds: 'yarn',
    },
    {
      questId: 'bat-chao-dem-pho-co',
      female: false,
      older: true,
      coat: '#9a6a48',
      trousers: '#4a4f6b',
      headwear: { kind: 'beret', paint: '#5d4a3e' },
      holds: 'bowl',
    },
    {
      questId: 'la-co-tren-dinh',
      female: false,
      coat: '#3e5fa8',
      trousers: '#5a5f78',
      hair: 'curly',
      holds: 'flag',
    },
    {
      questId: 'loi-nhan-ben-song',
      female: true,
      coat: '#4fa3cf',
      trousers: '#f4ead8',
      hair: 'twin-buns',
      holds: 'phone',
    },
    {
      questId: 'hoang-hon-ma-pi-leng',
      female: true,
      glasses: true,
      coat: '#ee8a4a',
      trousers: '#5b4a6e',
      hair: 'bob',
      holds: 'postcards',
    },
    {
      questId: 'nguoi-trong-tam-anh-cu',
      female: false,
      older: true,
      glasses: true,
      coat: '#7b8a55',
      trousers: '#5a5148',
      headwear: { kind: 'cap', paint: '#5a5148' },
      holds: 'camera',
    },
    {
      questId: 'hat-giong-tam-giac-mach',
      female: true,
      older: true,
      coat: '#4d8f86',
      trousers: '#5b4a6e',
      headwear: { kind: 'headscarf', paint: '#d8447a' },
      basket: 'flowers',
      holds: 'seeds',
    },
  ],
  quests,
);

const reachOf = (obstacle: HaGiangSites['buildings'][number]['obstacle']): number =>
  obstacle.shape === 'circle'
    ? obstacle.radiusM
    : Math.hypot(obstacle.halfWidthM, obstacle.halfLengthM);
/** Wide enough that nobody waits hidden behind a sign, whichever way the rider arrives. */
const SIGN_CLEAR_M = 6.5;
/** Trees keep further away to leave the view open; somebody may wait right beside a sight. */
const LANDMARK_CLEAR_M = 20;

const built = new WeakMap<HaGiangSites, readonly StandingSpot[]>();
/** Where everybody stands, one place per quest; plants, stones and passers-by keep clear of it. */
export function haGiangQuestSpots(sites: HaGiangSites): readonly StandingSpot[] {
  let spots = built.get(sites);
  if (!spots) {
    spots = standingSpots({
      network: haGiangNetwork,
      people: quests.map(({ id, giver }) => {
        const segment = haGiangNetwork.segments.find((entry) => entry.id === giver.segmentId);
        const stop = segment?.stops.find((entry) => entry.id === giver.id);
        if (!stop) throw new Error(`Missing stop of quest ${id}`);
        return { id, segmentId: giver.segmentId, stopM: stop.distM };
      }),
      keepOut: [
        ...sites.buildings.map(({ obstacle }) => ({
          x: obstacle.x,
          y: obstacle.y,
          radiusM: reachOf(obstacle),
        })),
        ...[...sites.buildings.map(({ sign }) => sign), ...sites.signs].map(({ x, y }) => ({
          x,
          y,
          radiusM: SIGN_CLEAR_M,
        })),
        ...sites.landmarks.map((site) => ({
          ...site,
          radiusM: Math.min(site.radiusM, LANDMARK_CLEAR_M),
        })),
      ],
      hasRail: createGuardRailLookup(haGiangGuardRails),
    });
    built.set(sites, spots);
  }
  return spots;
}
