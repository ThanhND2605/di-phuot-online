import {
  BUILDING_ROAD_CLEAR_M,
  STANDING,
  STONE_RADIUS_M,
  TERRAIN_CARVE,
  createGuardRailLookup,
  createLocalProjection,
  isMarketDay,
  parseLifeRules,
  placePoiBuildings,
  poiSegmentId,
  sampleRouteAt,
  zoneWeights,
} from '@phuot/shared';
import type { Obstacle, PlacedScene, PoiBuildingPlacement, RoadsideLifeInput } from '@phuot/shared';
import { haGiangGuardRails } from './guardrails.ts';
import { branchLandmarks, landmarks } from './landmarks.ts';
import type { LandmarkDef } from './landmarks.ts';
import { haGiangNetwork } from './network.ts';
import { poiBuildingCatalog } from './poi-buildings.ts';
import { haGiangPois } from './pois.ts';
import { haGiangQuestSpots } from './quest-people.ts';
import { haGiangRoadside } from './roadside.ts';
import { haGiangSoundZones } from './sound-zones.ts';
import { stopLandmarkSites, stopLandmarks } from './stop-landmarks.ts';

const hour = (h: number): number => h * 60;
const one = { min: 1, max: 1 };

// Densities are authored for feel: a face every couple of hundred metres on the open road, a
// lively street in town. They are not census data.
export const haGiangLifeRules = parseLifeRules({
  profiles: [
    {
      kind: 'walker',
      group: 'person',
      radiusM: 0.4,
      count: one,
      lateral: { minM: 5, maxM: 6.5 },
      strollM: 4,
      place: { village: 0.6, country: 0.09 },
      hours: { fromMin: hour(5), toMin: hour(19.5) },
      rainMul: 0.3,
      seasonMul: { 'hoa-dao': 1.2 },
    },
    {
      kind: 'child',
      group: 'person',
      radiusM: 0.9,
      count: { min: 1, max: 3 },
      lateral: { minM: 5.2, maxM: 6.5 },
      strollM: 0,
      place: { village: 0.6, country: 0.05 },
      hours: { fromMin: hour(6), toMin: hour(18.5) },
      rainMul: 0.15,
      // School holidays.
      seasonMul: { 'he-lua-xanh': 1.3 },
    },
    {
      kind: 'farmer',
      group: 'person',
      radiusM: 0.6,
      count: one,
      lateral: { minM: 6, maxM: 7.5 },
      strollM: 0,
      place: { village: 0.15, country: 0.09 },
      hours: { fromMin: hour(5), toMin: hour(18) },
      rainMul: 0.5,
      // Transplanting and harvest bring whole families to the terraces; winter fields rest.
      seasonMul: { 'nuoc-do': 1.8, 'lua-chin': 1.8, 'hoa-cai': 0.6, 'hoa-dao': 0.7 },
    },
    {
      kind: 'sitter',
      group: 'person',
      radiusM: 0.4,
      count: one,
      lateral: { minM: 5.8, maxM: 6.8 },
      strollM: 0,
      place: { village: 0.9, country: 0.6 },
      hours: { fromMin: hour(5.5), toMin: hour(21.5) },
      // Food stalls have awnings, so rain sends fewer of them home.
      rainMul: 0.45,
      seasonMul: {},
    },
    {
      kind: 'buffalo',
      group: 'animal',
      radiusM: 1.4,
      count: { min: 1, max: 2 },
      lateral: { minM: 6, maxM: 7.5 },
      strollM: 0,
      place: { village: 0.02, country: 0.08 },
      hours: { fromMin: hour(6), toMin: hour(18) },
      rainMul: 0.6,
      seasonMul: { 'nuoc-do': 1.4, 'hoa-cai': 0.6 },
    },
    {
      kind: 'goat',
      group: 'animal',
      radiusM: 1.2,
      count: { min: 2, max: 4 },
      lateral: { minM: 6, maxM: 7.5 },
      strollM: 0,
      place: { village: 0.04, country: 0.09 },
      hours: { fromMin: hour(6.5), toMin: hour(18) },
      rainMul: 0.4,
      seasonMul: {},
    },
    {
      kind: 'pig',
      group: 'animal',
      radiusM: 0.9,
      count: { min: 1, max: 3 },
      lateral: { minM: 5.5, maxM: 7 },
      strollM: 0,
      place: { village: 0.35, country: 0.03 },
      hours: { fromMin: hour(5.5), toMin: hour(18.5) },
      rainMul: 0.5,
      seasonMul: {},
    },
    {
      kind: 'dog',
      group: 'animal',
      radiusM: 0.4,
      count: one,
      lateral: { minM: 5, maxM: 6.5 },
      strollM: 3,
      place: { village: 0.5, country: 0.04 },
      hours: { fromMin: hour(4.5), toMin: hour(23.5) },
      rainMul: 0.4,
      seasonMul: {},
    },
    {
      kind: 'chicken',
      group: 'animal',
      radiusM: 0.9,
      count: { min: 2, max: 6 },
      lateral: { minM: 5.2, maxM: 7 },
      strollM: 0,
      place: { village: 0.6, country: 0.04 },
      hours: { fromMin: hour(5), toMin: hour(18) },
      rainMul: 0.3,
      seasonMul: {},
    },
  ],
  vehicles: [
    {
      kind: 'motorbike',
      halfWidthM: 0.4,
      halfLengthM: 1,
      laneOffsetM: 1.7,
      cruiseMps: 10,
      weight: 7,
    },
    {
      kind: 'truck',
      halfWidthM: 1.1,
      halfLengthM: 3.2,
      laneOffsetM: 1.6,
      cruiseMps: 7,
      weight: 2,
    },
    {
      kind: 'coach',
      halfWidthM: 1.2,
      halfLengthM: 4.5,
      laneOffsetM: 1.6,
      cruiseMps: 8,
      weight: 1,
    },
  ],
  // Highland markets are weekly, or every six days like Sà Phìn's "chợ lùi". The first days are
  // spread so that a three-day trip meets some of them along the way.
  markets: [
    { zoneId: 'village-quan-ba', everyDays: 7, firstDay: 0 },
    { zoneId: 'village-yen-minh', everyDays: 7, firstDay: 1 },
    { zoneId: 'village-dinh-thu-ho-vuong', everyDays: 6, firstDay: 1 },
    { zoneId: 'village-pho-co-dong-van', everyDays: 7, firstDay: 2 },
    { zoneId: 'village-meo-vac', everyDays: 7, firstDay: 2 },
    { zoneId: 'village-du-gia', everyDays: 7, firstDay: 3 },
  ],
});

/** Sound zone ids holding a market on this trip day (0 is the first day). */
export function haGiangMarketDays(day: number): string[] {
  return haGiangLifeRules.markets
    .filter((market) => isMarketDay(market, day))
    .map((market) => market.zoneId);
}

interface Circle {
  x: number;
  y: number;
  radiusM: number;
}

/**
 * What already stands beside the road. The game has built all of this before it needs the people,
 * and knows the exact landmark models, so it should pass its own; every client then agrees.
 */
export interface HaGiangSites {
  buildings: readonly PoiBuildingPlacement[];
  /** Exclusion circles of the placed landmark and stop models. */
  landmarks: readonly Circle[];
  /** Centres of the signs that stand without a building. */
  signs: readonly { x: number; y: number }[];
}

const MAIN_SEGMENT_ID = haGiangPois.routeId;
const SIGN_OFFSET_M = TERRAIN_CARVE.halfWidthM + 2.1;
const SIGN_RADIUS_M = 0.7;
const STOP_MODEL_CLEAR_M = 11;
const projection = createLocalProjection(haGiangNetwork.origin);

const circlesAt = (defs: readonly LandmarkDef[]): readonly Circle[] =>
  defs.map((def) => ({ ...projection.toLocal(def), radiusM: def.exclusionM }));
const landmarkCircles = circlesAt([...landmarks, ...branchLandmarks]);
// Riders park and collect stamps at the stop itself, up to 80 m from its model.
const arrivalCircles = circlesAt(stopLandmarks);

function pointsOf(segmentId: string) {
  const segment = haGiangNetwork.segments.find((entry) => entry.id === segmentId);
  if (!segment) throw new Error(`Unknown life segment: ${segmentId}`);
  return segment.points;
}

/**
 * The exact spot depends on the 3D model; the authored side and clearance are known here. Close
 * enough that placePoiBuildings gives the same buildings as in the game.
 */
function stopCircles(): Circle[] {
  return stopLandmarks.map((def) => {
    const segment = haGiangNetwork.segments.find((entry) =>
      entry.stops.some((stop) => stop.id === def.stopId),
    );
    const stop = segment?.stops.find((entry) => entry.id === def.stopId);
    if (!segment || !stop) throw new Error(`Missing life stop: ${def.id}`);
    const alongM = stopLandmarkSites[def.id]?.alongM ?? 0;
    const at = sampleRouteAt(segment.points, stop.distM + alongM);
    const heading = (def.headingDeg * Math.PI) / 180;
    const offsetM = STOP_MODEL_CLEAR_M + def.exclusionM;
    return {
      x: at.x - Math.sin(heading) * offsetM,
      y: at.y + Math.cos(heading) * offsetM,
      radiusM: def.exclusionM,
    };
  });
}

/** Stand-in for callers without a 3D world, such as tests and scripts. */
function defaultSites(): HaGiangSites {
  const stops = stopCircles();
  const { placed, signOnly } = placePoiBuildings({
    network: haGiangNetwork,
    mainSegmentId: MAIN_SEGMENT_ID,
    pois: haGiangPois.pois,
    catalog: poiBuildingCatalog,
    guardRails: haGiangGuardRails,
    keepOut: [...landmarkCircles, ...stops],
  });
  const bare = new Set(signOnly);
  const boards = [
    ...haGiangPois.pois
      .filter((poi) => bare.has(poi.id))
      .map((poi) => ({ ...poi, segmentId: poiSegmentId(poi, MAIN_SEGMENT_ID) })),
    ...haGiangNetwork.segments.flatMap(({ id, stops: list }) =>
      list.map((stop) => ({ ...stop, segmentId: id })),
    ),
  ];
  const signs = boards.map((board) => {
    const road = sampleRouteAt(pointsOf(board.segmentId), board.distM);
    const spot = projection.toLocal(board);
    const rightX = Math.cos(road.headingRad);
    const rightY = -Math.sin(road.headingRad);
    const side = (spot.x - road.x) * rightX + (spot.y - road.y) * rightY < 0 ? -1 : 1;
    return {
      x: road.x + rightX * side * SIGN_OFFSET_M,
      y: road.y + rightY * side * SIGN_OFFSET_M,
    };
  });
  return { buildings: placed, landmarks: stops, signs };
}

const circle = ({ x, y, radiusM }: Circle): Obstacle => ({
  shape: 'circle',
  kind: 'house',
  x,
  y,
  radiusM,
});

export function haGiangLifeInput(
  seed: number,
  sites: HaGiangSites = defaultSites(),
  /** What waits beside the road on this trip; nobody strolls through a stall. */
  scenes: readonly PlacedScene[] = [],
): RoadsideLifeInput {
  const signs = [...sites.buildings.map((building) => building.sign), ...sites.signs];
  return {
    network: haGiangNetwork,
    rules: haGiangLifeRules,
    seed,
    villageAt: (segmentId, distM) => zoneWeights(haGiangSoundZones, segmentId, distM).village,
    obstacles: [
      ...sites.buildings.map((building) => building.obstacle),
      ...signs.map(({ x, y }) => circle({ x, y, radiusM: SIGN_RADIUS_M })),
      ...[...landmarkCircles, ...arrivalCircles, ...sites.landmarks].map(circle),
      ...haGiangQuestSpots(sites).map(({ x, y }) => circle({ x, y, radiusM: STANDING.radiusM })),
      ...haGiangRoadside(sites).stones.map(({ x, y }) => circle({ x, y, radiusM: STONE_RADIUS_M })),
      ...scenes.flatMap(({ clear }) => clear.map(circle)),
    ],
    stalls: sites.buildings
      .filter((building) => building.kind === 'food')
      .map(({ segmentId, distM, side }) => ({
        segmentId,
        distM,
        side,
        frontM: BUILDING_ROAD_CLEAR_M,
      })),
    hasRail: createGuardRailLookup(haGiangGuardRails),
  };
}
