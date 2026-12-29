import {
  createGuardRailLookup,
  createScenePlacer,
  createWideScenePlacer,
  parseRoadsideScenes,
  STONE_RADIUS_M,
} from '@phuot/shared';
import type { Obstacle, PlacedScene, RoadsideEventSpot, RoadsideScene } from '@phuot/shared';
import { eventDefs } from './events.ts';
import { haGiangGuardRails } from './guardrails.ts';
import type { HaGiangSites } from './life.ts';
import { haGiangNetwork } from './network.ts';
import { haGiangQuestSpots } from './quest-people.ts';
import { haGiangRoadside } from './roadside.ts';
import { haGiangRoadsideEvents } from './roadside-events.ts';
import type { RoadsideTrip } from './roadside-events.ts';
import { groundsOf } from './open-ground.ts';
import { goldenHarvest, kiteMeadow, tetMarket } from './wide-scenes.ts';

/**
 * Cảnh chờ bên đường, đúng như lời thẻ sự kiện kể. Trang phục theo nghề và tuổi, không suy ra dân
 * tộc. Mỗi cảnh có một màu và một dấu hiệu cao riêng để nhận ra từ xa.
 */
export const roadsideScenes: readonly RoadsideScene[] = parseRoadsideScenes(
  [
    {
      // Gánh ngô: đòn gánh, hai thúng ngô, bếp than hồng dưới ô.
      eventId: 'corn-seller',
      people: [
        {
          rightM: 0.35,
          outM: 6.75,
          age: 'adult',
          female: true,
          coat: '#d8447a',
          trousers: '#4a4f6b',
          hair: 'bun',
          headwear: { kind: 'headscarf', paint: '#ffc53d' },
          does: 'grill',
          holds: 'fan',
        },
      ],
      things: [
        { kind: 'brazier', rightM: 0.35, outM: 5.7 },
        { kind: 'corn-baskets', rightM: 2.35, outM: 6.2, turnDeg: 12 },
        { kind: 'parasol', rightM: -0.75, outM: 7, paint: '#e4452f', trim: '#ffd257' },
        { kind: 'stool', rightM: -0.95, outM: 5.75, paint: '#3e7fc1' },
        { kind: 'stool', rightM: -1.75, outM: 5.95, paint: '#e4452f' },
      ],
      smoke: { rightM: 0.35, outM: 5.75, fromM: 0.75, paint: '#efebf3', size: 1 },
    },
    {
      // Mái lá ven đường, bàn thấp với ấm chén, bếp đất đun nước và ghế trống cho khách.
      eventId: 'tea-invite',
      people: [
        {
          rightM: 1.55,
          outM: 5.75,
          turnDeg: -14,
          age: 'elder',
          female: false,
          coat: '#4d8f86',
          trousers: '#5a5148',
          hair: 'short',
          headwear: { kind: 'beret', paint: '#37476f' },
          does: 'offer',
          holds: 'cup',
        },
        {
          rightM: -0.95,
          outM: 7,
          turnDeg: 25,
          age: 'elder',
          female: true,
          coat: '#8a6bb0',
          trousers: '#4a4f6b',
          hair: 'bun',
          headwear: { kind: 'headscarf', paint: '#e9a23b' },
          does: 'sit',
          holds: 'cup',
        },
      ],
      things: [
        { kind: 'thatch-roof', rightM: 0, outM: 7.05 },
        { kind: 'tea-table', rightM: 0.1, outM: 6.65 },
        { kind: 'stool', rightM: -0.35, outM: 5.65, paint: '#e4573d' },
        { kind: 'stool', rightM: 0.55, outM: 5.65, paint: '#3e7fc1' },
        { kind: 'kettle-stove', rightM: -2.5, outM: 7.1 },
      ],
      smoke: { rightM: -2.5, outM: 7.1, fromM: 0.95, paint: '#f1eef7', size: 0.8 },
    },
    kiteMeadow,
    tetMarket,
    goldenHarvest,
    {
      // Quán bánh bên đồi hoa: bạt hồng tím, chảo bánh nóng và những vạt tam giác mạch.
      eventId: 'banh-tam-giac-mach',
      people: [
        {
          rightM: 0.2,
          outM: 7.55,
          age: 'adult',
          female: true,
          coat: '#7a5aa6',
          trousers: '#4a4f6b',
          hair: 'bun',
          headwear: { kind: 'headscarf', paint: '#f28bb8' },
          does: 'offer',
          holds: 'cake',
        },
        {
          rightM: -2.3,
          outM: 5.95,
          turnDeg: 15,
          age: 'child',
          female: false,
          size: 0.74,
          coat: '#4fa3cf',
          trousers: '#5a5f78',
          hair: 'short',
          does: 'stand',
          holds: 'cake',
        },
      ],
      things: [
        { kind: 'cake-stall', rightM: 0.2, outM: 6.6, paint: '#b355b8', trim: '#ffc2dd' },
        { kind: 'cake-griddle', rightM: 2.6, outM: 7 },
        { kind: 'stool', rightM: -1.2, outM: 5.65, paint: '#d8447a' },
        { kind: 'buckwheat', rightM: 4.7, outM: 6.3 },
        { kind: 'buckwheat', rightM: -4.1, outM: 6.5 },
        { kind: 'buckwheat', rightM: -6.7, outM: 6.3 },
      ],
      smoke: { rightM: 2.6, outM: 7.05, fromM: 0.8, paint: '#efe2f0', size: 0.95 },
    },
  ],
  eventDefs,
);

const circle = (at: { x: number; y: number }, radiusM: number): Obstacle => ({
  shape: 'circle',
  kind: 'house',
  x: at.x,
  y: at.y,
  radiusM,
});
const SIGN_RADIUS_M = 0.7;
/** Riders who come for a favour must reach its giver. */
const QUEST_CLEAR_M = 2;

type Placer = (spot: RoadsideEventSpot) => PlacedScene;
const placers = new WeakMap<HaGiangSites, Placer>();
function placerFor(sites: HaGiangSites): Placer {
  let placer = placers.get(sites);
  if (!placer) {
    const wide = createWideScenePlacer({
      network: haGiangNetwork,
      scenes: roadsideScenes,
      groundsOf,
    });
    const signs = [...sites.buildings.map(({ sign }) => sign), ...sites.signs];
    const small = createScenePlacer({
      network: haGiangNetwork,
      scenes: roadsideScenes,
      hasRail: createGuardRailLookup(haGiangGuardRails),
      // Landmarks keep twelve metres from every road, further out than any scene reaches.
      obstacles: [
        ...sites.buildings.map(({ obstacle }) => obstacle),
        ...signs.map((sign) => circle(sign, SIGN_RADIUS_M)),
        ...haGiangQuestSpots(sites).map((spot) => circle(spot, QUEST_CLEAR_M)),
        ...haGiangRoadside(sites).stones.map((stone) => circle(stone, STONE_RADIUS_M)),
      ],
    });
    placer = (spot) => (groundsOf(spot.eventId) ? wide : small)(spot);
    placers.set(sites, placer);
  }
  return placer;
}

const placed = new WeakMap<
  readonly RoadsideEventSpot[],
  WeakMap<HaGiangSites, readonly PlacedScene[]>
>();
/** What riders of this trip see beside the road; the same list for the same trip and sites. */
export function haGiangRoadsideScenes(
  trip: RoadsideTrip,
  sites: HaGiangSites,
): readonly PlacedScene[] {
  const spots = haGiangRoadsideEvents(trip);
  let bySites = placed.get(spots);
  if (!bySites) placed.set(spots, (bySites = new WeakMap()));
  let scenes = bySites.get(sites);
  if (!scenes) bySites.set(sites, (scenes = spots.map(placerFor(sites))));
  return scenes;
}
