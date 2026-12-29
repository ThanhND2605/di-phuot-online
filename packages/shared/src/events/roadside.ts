import { placeRandom } from '../life/random.ts';
import type { NetPos } from '../network/position.ts';
import type { SeasonId } from '../season/season.ts';
import type { EventDef } from './schema.ts';
import { initEventState, nextEvent } from './scheduler.ts';

type Side = 1 | -1;

export interface RoadPlace {
  readonly segmentId: string;
  readonly distM: number;
  /** 1 is the right of somebody riding towards increasing distance. */
  readonly side: Side;
}
export interface RoadsideEventSpot extends RoadPlace {
  /** Unique within a trip and a valid slug, so a save can list the places already visited. */
  readonly id: string;
  readonly eventId: string;
}
interface EventRoad {
  /** A slug, as in the road network. */
  readonly id: string;
  readonly lengthM: number;
}
export interface RoadsideEventInput {
  readonly seed: number;
  readonly seasonId?: SeasonId;
  readonly ratePerKm: number;
  readonly defs: readonly EventDef[];
  /** The limit of an event per trip is spent on the roads named first. */
  readonly roads: readonly EventRoad[];
  isFree(segmentId: string, distM: number, side: Side): boolean;
  /** Events as wide as a market or a field, which cannot stand just anywhere beside a road. */
  readonly wide?:
    | {
        /** Every piece of ground for this event; undefined when it needs none. */
        groundsOf(eventId: string): readonly RoadPlace[] | undefined;
        awayM(a: RoadPlace, b: RoadPlace): number;
      }
    | undefined;
}

/** How far along its road a place may move to find room. */
export const ROADSIDE_SNAP_M = 600;
/** Valleys lie further apart than verges. */
export const OPEN_GROUND_REACH_M = 4000;
/** What moved that far still leaves the places of its neighbours alone. */
export const PLACES_APART_M = 1000;

const SNAP_STEP_M = 10;
// A pick lies at the end of its step, so the step is short next to the kilometres between picks.
const RIDE_STEP_M = 100;
// The live events of the same trip draw from the same rule and must not repeat these picks.
const ROADSIDE_SEED_SALT = 0x165667b1;
const CLEAR = { raining: false, fog: false };

interface Drawn {
  eventId: string;
  road: EventRoad;
  distM: number;
}

/** What the live rule would bring somebody who rides every road once, in the given order. */
function pickAlong({
  seed,
  seasonId,
  ratePerKm,
  defs,
  roads,
}: Omit<RoadsideEventInput, 'isFree' | 'wide'>): Drawn[] {
  const waiting = new Set(defs.filter((def) => def.roadside).map(({ id }) => id));
  // The rule keeps roadside picks to itself. The others stay in: they take their share as before.
  const visible = defs.map((def) => ({ ...def, roadside: undefined }));
  const picks: Drawn[] = [];
  let eventState = initEventState(seed ^ ROADSIDE_SEED_SALT);
  let startM = 0;
  for (const road of roads) {
    for (let fromM = 0; fromM < road.lengthM; fromM += RIDE_STEP_M) {
      const distM = Math.min(fromM + RIDE_STEP_M, road.lengthM);
      const next = nextEvent(
        eventState,
        {
          prevDistM: startM + fromM,
          nextDistM: startM + distM,
          weather: CLEAR,
          prevWeather: CLEAR,
          simEvents: [],
          fogZone: false,
          seasonId,
        },
        visible,
        ratePerKm,
      );
      eventState = next.eventState;
      if (next.event && waiting.has(next.event.id))
        picks.push({ eventId: next.event.id, road, distM });
    }
    startM += road.lengthM;
  }
  return picks;
}

/** The nearest room on the same road, on the preferred side when both have some. */
function findRoom(
  { road, distM }: Drawn,
  sides: readonly Side[],
  isFree: RoadsideEventInput['isFree'],
): { distM: number; side: Side } | undefined {
  for (let shiftM = 0; shiftM <= ROADSIDE_SNAP_M; shiftM += SNAP_STEP_M)
    for (const atM of shiftM === 0 ? [distM] : [distM + shiftM, distM - shiftM]) {
      if (atM < 0 || atM > road.lengthM) continue;
      const side = sides.find((entry) => isFree(road.id, atM, entry));
      if (side) return { distM: atM, side };
    }
  return undefined;
}

/** The nearest piece of ground on the same road that keeps its distance from every other place. */
function findGround(
  { road, distM }: Drawn,
  grounds: readonly RoadPlace[],
  isApart: (place: RoadPlace) => boolean,
): RoadPlace | undefined {
  let best: RoadPlace | undefined;
  let bestM = OPEN_GROUND_REACH_M;
  for (const ground of grounds) {
    if (ground.segmentId !== road.id) continue;
    const shiftM = Math.abs(ground.distM - distM);
    if (shiftM > bestM || (best && shiftM === bestM) || !isApart(ground)) continue;
    best = ground;
    bestM = shiftM;
  }
  return best;
}

/** The fixed places of one trip; the same for everybody who rides it. */
export function roadsideEventSpots(input: RoadsideEventInput): RoadsideEventSpot[] {
  const { wide } = input;
  const picks = pickAlong(input);
  const rooms = new Map<Drawn, RoadPlace>();
  const pending: { pick: Drawn; grounds: readonly RoadPlace[] }[] = [];
  for (const pick of picks) {
    const { eventId, road } = pick;
    const grounds = wide?.groundsOf(eventId);
    if (grounds) {
      pending.push({ pick, grounds });
      continue;
    }
    // Drawn per place, so a pick that finds no room changes nothing about the others.
    const random = placeRandom(input.seed, `roadside-event:${road.id}:${pick.distM}`);
    const room = findRoom(pick, random() < 0.5 ? [1, -1] : [-1, 1], input.isFree);
    if (room) rooms.set(pick, { segmentId: road.id, ...room });
  }
  // Last, because a wide place has to move around the small ones and never the other way round.
  for (const { pick, grounds } of pending) {
    const taken = [...rooms.values()];
    const room = findGround(pick, grounds, (place) =>
      taken.every((other) => wide!.awayM(place, other) >= PLACES_APART_M),
    );
    if (room) rooms.set(pick, room);
  }
  return picks.flatMap((pick) => {
    const room = rooms.get(pick);
    if (!room) return [];
    const { segmentId, distM, side } = room;
    const id = `${segmentId}-${Math.round(distM)}`;
    return [{ id, eventId: pick.eventId, segmentId, distM, side }];
  });
}

/** The place with the smallest gap from 0 to withinM; a negative gap is out of reach. */
function closest(
  spots: readonly RoadsideEventSpot[],
  segmentId: string,
  withinM: number,
  usedIds: readonly string[],
  gapM: (distM: number) => number,
): RoadsideEventSpot | undefined {
  let best: RoadsideEventSpot | undefined;
  let bestM = Infinity;
  for (const spot of spots) {
    if (spot.segmentId !== segmentId || usedIds.includes(spot.id)) continue;
    const gap = gapM(spot.distM);
    if (gap < 0 || gap > withinM || gap >= bestM) continue;
    best = spot;
    bestM = gap;
  }
  return best;
}

/** The next place the bike comes to on its own road. */
export function roadsideSpotAhead(
  spots: readonly RoadsideEventSpot[],
  { segmentId, distM, dir }: NetPos,
  withinM: number,
  usedIds: readonly string[] = [],
): RoadsideEventSpot | undefined {
  return closest(spots, segmentId, withinM, usedIds, (atM) => (atM - distM) * dir);
}

/** The nearest place around the bike, whether or not it has just gone past. */
export function roadsideSpotNear(
  spots: readonly RoadsideEventSpot[],
  { segmentId, distM }: Pick<NetPos, 'segmentId' | 'distM'>,
  radiusM: number,
  usedIds: readonly string[] = [],
): RoadsideEventSpot | undefined {
  return closest(spots, segmentId, radiusM, usedIds, (atM) => Math.abs(atM - distM));
}
