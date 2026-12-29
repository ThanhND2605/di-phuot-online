import {
  createGuardRailLookup,
  createScenePlacer,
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
    {
      // Trẻ em vẫy chào, thả diều và ôm hoa chờ chụp ảnh.
      eventId: 'photo-kids',
      people: [
        {
          rightM: 0,
          outM: 5.6,
          age: 'child',
          female: true,
          size: 0.74,
          coat: '#f6c343',
          trousers: '#3f4a72',
          hair: 'twin-buns',
          does: 'stand',
          holds: 'flowers',
        },
        {
          rightM: 1.45,
          outM: 6,
          turnDeg: -10,
          age: 'child',
          female: false,
          size: 0.84,
          coat: '#3e8fd0',
          trousers: '#4a4f6b',
          hair: 'short',
          headwear: { kind: 'cap', paint: '#e4452f' },
          does: 'kite',
        },
        {
          rightM: -1.35,
          outM: 5.9,
          turnDeg: 12,
          age: 'child',
          female: true,
          size: 0.66,
          coat: '#ee6f9a',
          trousers: '#5b4a6e',
          hair: 'long',
          does: 'stand',
          holds: 'pinwheel',
        },
      ],
      things: [
        { kind: 'kite', rightM: 1.15, outM: 5.65, paint: '#e4362a', trim: '#ffd23f', heightM: 28 },
        { kind: 'tied-kite', rightM: 3.6, outM: 7, paint: '#ff5fa2', trim: '#4fd0e0', heightM: 20 },
        { kind: 'flower-tubs', rightM: -2.9, outM: 6.1 },
        { kind: 'flower-tubs', rightM: 2.9, outM: 6 },
      ],
    },
    {
      // Chợ phiên ngày Tết: quán cháo nóng, sạp hàng, cành đào, cây nêu và dây cờ.
      eventId: 'cho-tet',
      people: [
        {
          rightM: 1.9,
          outM: 8.05,
          age: 'adult',
          female: true,
          coat: '#e4573d',
          trousers: '#4a4f6b',
          hair: 'bun',
          headwear: { kind: 'headscarf', paint: '#f6d27a' },
          does: 'offer',
          holds: 'bowl',
        },
        {
          rightM: -2.2,
          outM: 8.05,
          age: 'elder',
          female: false,
          coat: '#37528f',
          trousers: '#5a5148',
          hair: 'short',
          headwear: { kind: 'beret', paint: '#2e3d6b' },
          does: 'stand',
        },
        {
          rightM: -0.1,
          outM: 5.7,
          turnDeg: 20,
          age: 'child',
          female: true,
          size: 0.72,
          coat: '#e23b5a',
          trousers: '#5b4a6e',
          hair: 'twin-buns',
          does: 'stand',
          holds: 'pinwheel',
        },
        {
          rightM: 1.35,
          outM: 5.55,
          turnDeg: 135,
          age: 'adult',
          female: false,
          coat: '#f0b232',
          trousers: '#3f4a72',
          hair: 'short',
          does: 'stand',
        },
        {
          rightM: -2.9,
          outM: 5.55,
          turnDeg: -140,
          age: 'elder',
          female: true,
          coat: '#8a6bb0',
          trousers: '#4a4f6b',
          hair: 'bun',
          headwear: { kind: 'headscarf', paint: '#e23b5a' },
          does: 'stand',
        },
      ],
      things: [
        { kind: 'porridge-stall', rightM: 1.9, outM: 7.15, paint: '#e4452f', trim: '#ffd257' },
        { kind: 'goods-stall', rightM: -2.2, outM: 7.15, paint: '#2f9c8a', trim: '#fff3d6' },
        { kind: 'new-year-pole', rightM: -0.15, outM: 7.6, paint: '#e4362a', heightM: 9 },
        { kind: 'peach-tree', rightM: 4.6, outM: 6.6 },
        { kind: 'peach-tree', rightM: -4.9, outM: 6.6 },
      ],
      smoke: { rightM: 2.52, outM: 6.87, fromM: 2.75, paint: '#f3ecf2', size: 1 },
    },
    {
      // Ruộng vàng đang gặt: thợ gặt rải dọc bờ, lúa bó, cây rơm và chỗ mời nước.
      eventId: 'mua-gat',
      people: [
        {
          rightM: 0.5,
          outM: 5.7,
          age: 'adult',
          female: true,
          coat: '#d8447a',
          trousers: '#4f5a78',
          hair: 'bun',
          headwear: { kind: 'straw-hat', paint: '#f4d58d' },
          does: 'offer',
          holds: 'bowl',
        },
        {
          rightM: 6.2,
          outM: 6.5,
          turnDeg: 60,
          age: 'adult',
          female: false,
          coat: '#3e6fb0',
          trousers: '#4a4f6b',
          hair: 'short',
          headwear: { kind: 'straw-hat', paint: '#f4d58d' },
          does: 'harvest',
          holds: 'sickle',
        },
        {
          rightM: -6.4,
          outM: 6.5,
          turnDeg: -65,
          age: 'elder',
          female: true,
          coat: '#7a5aa6',
          trousers: '#4a4f6b',
          hair: 'bun',
          headwear: { kind: 'straw-hat', paint: '#f4d58d' },
          does: 'harvest',
          holds: 'sickle',
        },
        {
          rightM: 11.2,
          outM: 6.4,
          turnDeg: -70,
          age: 'adult',
          female: true,
          coat: '#e4573d',
          trousers: '#5b4a6e',
          hair: 'bun',
          headwear: { kind: 'straw-hat', paint: '#f4d58d' },
          does: 'harvest',
          holds: 'sickle',
        },
      ],
      things: [
        { kind: 'water-mat', rightM: -1, outM: 5.75 },
        { kind: 'straw-stack', rightM: -3.6, outM: 7.1 },
        { kind: 'rice-stand', rightM: 8.6, outM: 6.9 },
        { kind: 'rice-stand', rightM: -9, outM: 6.9 },
        { kind: 'straw-fire', rightM: 1.9, outM: 8 },
        { kind: 'sheaves', rightM: 3, outM: 6.1 },
        { kind: 'sheaves', rightM: -11.6, outM: 6 },
        { kind: 'bird-banner', rightM: 4.3, outM: 7.4, paint: '#e4362a', heightM: 8.5 },
        { kind: 'bird-banner', rightM: -7, outM: 7.8, paint: '#ff5fa2', heightM: 7.5 },
        { kind: 'bird-banner', rightM: 13, outM: 7.4, paint: '#ff5fa2', heightM: 7.5 },
      ],
      smoke: { rightM: 1.9, outM: 8, fromM: 0.35, paint: '#ece8f0', size: 1.1 },
    },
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
    const signs = [...sites.buildings.map(({ sign }) => sign), ...sites.signs];
    placer = createScenePlacer({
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
