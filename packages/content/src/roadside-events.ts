import { createStandingGround, poiSegmentId, roadsideEventSpots } from '@phuot/shared';
import type {
  DifficultyId,
  RoadNetwork,
  RoadsideEventInput,
  RoadsideEventSpot,
  SeasonId,
} from '@phuot/shared';
import { eventDefs, eventRatePerKm } from './events.ts';
import { haGiangGuardRails } from './guardrails.ts';
import { haGiangNetwork } from './network.ts';
import { haGiangPois } from './pois.ts';

export interface RoadsideTrip {
  seed: number;
  seasonId: SeasonId;
  difficultyId: DifficultyId;
}

/** Riders look for the way at a junction, not for a stall. */
const JUNCTION_CLEAR_M = 150;
/** Beyond the reach of the buttons of stops (200 m) and shops (120 m), so one shows at a time. */
const STOP_CLEAR_M = 240;
const POI_CLEAR_M = 160;
/** Room to pull over and to walk around whoever waits there. */
const RAIL_CLEAR_M = 6;

const MAIN_ID = haGiangPois.routeId;
/** An event has a limit per trip, spent in this order: the loop most people ride comes first. */
const RIDDEN_FIRST = [MAIN_ID, 'vong-du-gia'];
const roads: RoadNetwork['segments'] = [
  ...RIDDEN_FIRST.map((id) => {
    const road = haGiangNetwork.segments.find((segment) => segment.id === id);
    if (!road) throw new Error(`Missing road segment: ${id}`);
    return road;
  }),
  ...haGiangNetwork.segments.filter(({ id }) => !RIDDEN_FIRST.includes(id)),
];

interface Closed {
  fromM: number;
  toM: number;
  /** Both sides when missing. */
  side?: 1 | -1;
}

function closedAlong({ id, lengthM, stops }: (typeof roads)[number]): Closed[] {
  const around = (distM: number, clearM: number): Closed => ({
    fromM: distM - clearM,
    toM: distM + clearM,
  });
  const junctions = haGiangNetwork.junctions
    .flatMap(({ attachments }) => attachments)
    .filter(({ segmentId }) => segmentId === id);
  const rails = haGiangGuardRails.segments.find((segment) => segment.id === id)?.spans ?? [];
  return [
    ...[0, lengthM, ...junctions.map(({ distM }) => distM)].map((distM) =>
      around(distM, JUNCTION_CLEAR_M),
    ),
    ...stops.map(({ distM }) => around(distM, STOP_CLEAR_M)),
    ...haGiangPois.pois
      .filter((poi) => poiSegmentId(poi, MAIN_ID) === id)
      .map(({ distM }) => around(distM, POI_CLEAR_M)),
    ...rails.map(({ fromM, toM, side }) => ({
      fromM: fromM - RAIL_CLEAR_M,
      toM: toM + RAIL_CLEAR_M,
      side,
    })),
  ];
}

function createIsFree(): RoadsideEventInput['isFree'] {
  const closed = new Map(roads.map((road) => [road.id, closedAlong(road)]));
  const groundAt = createStandingGround(haGiangNetwork);
  return (segmentId, distM, side) =>
    !closed
      .get(segmentId)
      ?.some(
        (stretch) =>
          distM >= stretch.fromM &&
          distM <= stretch.toM &&
          (stretch.side === undefined || stretch.side === side),
      ) &&
    // On a hairpin the ground beside one bend can be the asphalt of the next.
    groundAt(segmentId, distM, side) !== undefined;
}
// The same for every trip, but not needed before the first one, so loading the game stays quick.
let isFree: RoadsideEventInput['isFree'] | undefined;

// The trip being ridden, and a few more for somebody going back and forth between rooms.
const MAX_TRIPS = 4;
const trips = new Map<string, readonly RoadsideEventSpot[]>();

/** Where people and stalls wait beside the road on this trip; everybody in a group gets the same. */
export function haGiangRoadsideEvents({
  seed,
  seasonId,
  difficultyId,
}: RoadsideTrip): readonly RoadsideEventSpot[] {
  const key = `${seed}/${seasonId}/${difficultyId}`;
  let spots = trips.get(key);
  if (!spots) {
    isFree ??= createIsFree();
    spots = roadsideEventSpots({
      seed,
      seasonId,
      ratePerKm: eventRatePerKm[difficultyId],
      defs: eventDefs,
      roads,
      isFree,
    });
    const [oldest] = trips.keys();
    if (oldest !== undefined && trips.size >= MAX_TRIPS) trips.delete(oldest);
    trips.set(key, spots);
  }
  return spots;
}
