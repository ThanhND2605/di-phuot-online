import {
  closedStretches,
  createStandingGround,
  isClosed,
  roadsideEventSpots,
  sampleRouteAt,
} from '@phuot/shared';
import type {
  DifficultyId,
  RoadNetwork,
  RoadPlace,
  RoadsideEventInput,
  RoadsideEventSpot,
  SeasonId,
} from '@phuot/shared';
import { eventDefs, eventRatePerKm } from './events.ts';
import { haGiangGuardRails } from './guardrails.ts';
import { haGiangNetwork } from './network.ts';
import { groundsOf } from './open-ground.ts';
import { haGiangPois } from './pois.ts';

export interface RoadsideTrip {
  seed: number;
  seasonId: SeasonId;
  difficultyId: DifficultyId;
}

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

function createIsFree(): RoadsideEventInput['isFree'] {
  const closed = closedStretches({
    network: haGiangNetwork,
    pois: haGiangPois.pois,
    mainSegmentId: MAIN_ID,
    guardRails: haGiangGuardRails,
    railClearM: RAIL_CLEAR_M,
  });
  const groundAt = createStandingGround(haGiangNetwork);
  return (segmentId, distM, side) =>
    !isClosed(closed.get(segmentId), distM, side) &&
    // On a hairpin the ground beside one bend can be the asphalt of the next.
    groundAt(segmentId, distM, side) !== undefined;
}
const byId = new Map(roads.map((road) => [road.id, road]));
const positionOf = ({ segmentId, distM }: RoadPlace) =>
  sampleRouteAt(byId.get(segmentId)!.points, distM);
const wide: RoadsideEventInput['wide'] = {
  groundsOf,
  awayM(a, b) {
    const [p, q] = [positionOf(a), positionOf(b)];
    return Math.hypot(p.x - q.x, p.y - q.y);
  },
};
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
      wide,
    });
    const [oldest] = trips.keys();
    if (oldest !== undefined && trips.size >= MAX_TRIPS) trips.delete(oldest);
    trips.set(key, spots);
  }
  return spots;
}
