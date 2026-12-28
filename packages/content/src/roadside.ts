import { createGuardRailLookup, createRoadside, STANDING } from '@phuot/shared';
import type { Obstacle, Roadside, RoadSign } from '@phuot/shared';
import { haGiangGuardRails } from './guardrails.ts';
import type { HaGiangSites } from './life.ts';
import { haGiangNetwork } from './network.ts';
import { haGiangQuestSpots } from './quest-people.ts';

const lengthOf = (segmentId: string): number => {
  const segment = haGiangNetwork.segments.find((entry) => entry.id === segmentId);
  if (!segment) throw new Error(`Missing road segment: ${segmentId}`);
  return segment.lengthM;
};
const stopAt = (segmentId: string, stopId: string): number => {
  const segment = haGiangNetwork.segments.find((entry) => entry.id === segmentId);
  const stop = segment?.stops.find((entry) => entry.id === stopId);
  if (!stop) throw new Error(`Missing road stop: ${stopId}`);
  return stop.distM;
};
const joinsMainAt = (segmentId: string): number => {
  const attachment = haGiangNetwork.junctions
    .find((entry) => entry.attachments.some((a) => a.segmentId === segmentId && onMain(entry)))
    ?.attachments.find((a) => a.segmentId === MAIN);
  if (!attachment) throw new Error(`Missing junction with the main road: ${segmentId}`);
  return attachment.distM;
};
type Junction = (typeof haGiangNetwork.junctions)[number];
const MAIN = 'ha-giang';
const onMain = (junction: Junction): boolean =>
  junction.attachments.some((a) => a.segmentId === MAIN);

const dongVanM = stopAt(MAIN, 'pho-co-dong-van');
const flagpoleM = lengthOf('lung-cu-cot-co');
const maLeM = lengthOf('lung-cu-ma-le');
/** Where the loop leaves provincial road 176 for national road 34 at Minh Ngọc. */
const QL34_FROM_M = 106_934;
const loopTowns = [
  { name: 'Mèo Vạc', atM: 0 },
  { name: 'Du Già', atM: stopAt('vong-du-gia', 'du-gia') },
  // The loop meets the main road a little before the centre of the city.
  { name: 'Hà Giang', atM: lengthOf('vong-du-gia') + 787 },
];

/** What the kilometre stones say; distances beyond a road end lead on along the next road. */
export const haGiangRoadSigns: readonly RoadSign[] = [
  {
    segmentId: MAIN,
    road: 'QL4C',
    towns: [
      { name: 'Hà Giang', atM: 0 },
      { name: 'Quản Bạ', atM: stopAt(MAIN, 'cong-troi-quan-ba') },
      { name: 'Yên Minh', atM: stopAt(MAIN, 'yen-minh') },
      { name: 'Đồng Văn', atM: dongVanM },
      { name: 'Mèo Vạc', atM: stopAt(MAIN, 'meo-vac') },
    ],
  },
  { segmentId: 'vong-du-gia', road: 'ĐT.176', toM: QL34_FROM_M, towns: loopTowns },
  { segmentId: 'vong-du-gia', road: 'QL34', fromM: QL34_FROM_M, towns: loopTowns },
  {
    // The survey carries no number for this road, so its stones only name the places.
    segmentId: 'lung-cu-sa-phin',
    road: '',
    towns: [
      { name: 'Sà Phìn', atM: 0 },
      { name: 'Lũng Cú', atM: lengthOf('lung-cu-sa-phin') + flagpoleM },
    ],
  },
  {
    segmentId: 'lung-cu-ma-le',
    road: 'ĐT.182B',
    towns: [
      { name: 'Đồng Văn', atM: joinsMainAt('lung-cu-ma-le') - dongVanM },
      { name: 'Lũng Cú', atM: maLeM + flagpoleM },
    ],
  },
  {
    segmentId: 'lung-cu-cot-co',
    road: 'ĐT.182B',
    towns: [
      { name: 'Đồng Văn', atM: joinsMainAt('lung-cu-ma-le') - dongVanM - maLeM },
      { name: 'Lũng Cú', atM: flagpoleM },
    ],
  },
];

const footprintRadius = (obstacle: Obstacle): number =>
  obstacle.shape === 'circle'
    ? obstacle.radiusM
    : Math.hypot(obstacle.halfWidthM, obstacle.halfLengthM);

const built = new WeakMap<HaGiangSites, Roadside>();
/** Posts, stones and plants beside the real roads, clear of everything that stands there. */
export function haGiangRoadside(sites: HaGiangSites): Roadside {
  let roadside = built.get(sites);
  if (!roadside) {
    roadside = createRoadside({
      network: haGiangNetwork,
      signs: haGiangRoadSigns,
      hasRail: createGuardRailLookup(haGiangGuardRails),
      keepOut: [
        ...sites.buildings.map(({ obstacle }) => ({
          x: obstacle.x,
          y: obstacle.y,
          radiusM: footprintRadius(obstacle) + 0.5,
        })),
        ...[...sites.buildings.map(({ sign }) => sign), ...sites.signs].map(({ x, y }) => ({
          x,
          y,
          radiusM: 0.5,
        })),
        ...sites.landmarks,
        ...haGiangQuestSpots(sites).map(({ x, y }) => ({ x, y, radiusM: 2 * STANDING.radiusM })),
      ],
    });
    built.set(sites, roadside);
  }
  return roadside;
}
