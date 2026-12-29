import type { Vec2 } from '../geo/projection.ts';
import type { RoadNetwork } from '../network/schema.ts';
import { createRoadCentreline } from '../world/road-surface.ts';
import type { RoadCentreline } from '../world/road-surface.ts';

type Side = 1 | -1;

export interface StandingPerson {
  readonly id: string;
  readonly segmentId: string;
  /** Distance of the stop along its road. */
  readonly stopM: number;
}
export interface StandingInput {
  readonly network: RoadNetwork;
  readonly people: readonly StandingPerson[];
  readonly keepOut: readonly { x: number; y: number; radiusM: number }[];
  hasRail(segmentId: string, distM: number, side: Side): boolean;
}
export interface StandingGround extends Vec2 {
  /** Looks at the road; clockwise from north. */
  readonly headingRad: number;
}
export interface StandingSpot extends StandingGround {
  readonly id: string;
  readonly segmentId: string;
  readonly distM: number;
  /** 1 is the right of somebody riding towards increasing distance. */
  readonly side: Side;
}

/** Past the reach of a bike on the asphalt, on the flat strip before the slope starts. */
export const STANDING = { lateralM: 5.9, radiusM: 0.6, gapM: 2.4, reachM: 40 } as const;

const FIRST_SHIFT_M = 4;
const SHIFT_STEP_M = 3;
const END_CLEAR_M = 1;
const ROAD_CLEAR_M = STANDING.lateralM - 0.8;

/** Where somebody beside the road would stand; nowhere if another bend or road runs there. */
export function createStandingGround(
  network: RoadNetwork,
): (segmentId: string, distM: number, side: Side) => StandingGround | undefined {
  const { lateralM } = STANDING;
  const lines = new Map<string, RoadCentreline>();
  const lineOf = (segmentId: string): RoadCentreline => {
    let line = lines.get(segmentId);
    if (!line) {
      const segment = network.segments.find((entry) => entry.id === segmentId);
      if (!segment) throw new RangeError(`Unknown segment: ${segmentId}`);
      line = createRoadCentreline(segment.points);
      lines.set(segmentId, line);
    }
    return line;
  };
  // Few places are ever asked about, so looking through flat copies of the roads is quicker than
  // building an index of all edges first, which would hold up the start of a trip.
  const tracks = network.segments.map(({ points }) =>
    Float64Array.from(points.flatMap(({ x, y }) => [x, y])),
  );
  const nearRoad = ({ x, y }: Vec2): boolean =>
    tracks.some((track) => {
      for (let i = 3; i < track.length; i += 2) {
        const ax = track[i - 3]! - x;
        const bx = track[i - 1]! - x;
        if (Math.min(ax, bx) > ROAD_CLEAR_M || Math.max(ax, bx) < -ROAD_CLEAR_M) continue;
        const ay = track[i - 2]! - y;
        const by = track[i]! - y;
        const dx = bx - ax;
        const dy = by - ay;
        const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
        if (Math.hypot(ax + t * dx, ay + t * dy) < ROAD_CLEAR_M) return true;
      }
      return false;
    });
  return (segmentId, distM, side) => {
    const road = lineOf(segmentId).at(distM);
    const at = {
      x: road.x + Math.cos(road.headingRad) * lateralM * side,
      y: road.y - Math.sin(road.headingRad) * lateralM * side,
    };
    if (nearRoad(at)) return undefined;
    return { ...at, headingRad: road.headingRad - (side * Math.PI) / 2 };
  };
}

/** Finds everybody a place beside the road near the stop, seen first by riders who arrive. */
export function standingSpots({
  network,
  people,
  keepOut,
  hasRail,
}: StandingInput): StandingSpot[] {
  const groundAt = createStandingGround(network);
  const { radiusM, gapM, reachM } = STANDING;

  const taken: StandingSpot[] = [];
  for (const { id, segmentId, stopM } of people) {
    const segment = network.segments.find((entry) => entry.id === segmentId);
    if (!segment) throw new RangeError(`Unknown segment: ${segmentId}`);
    const spotAt = (distM: number, side: Side): StandingSpot | undefined => {
      if (distM < END_CLEAR_M || distM > segment.lengthM - END_CLEAR_M) return undefined;
      if ([-1, 0, 1].some((d) => hasRail(segmentId, distM + d, side))) return undefined;
      const at = groundAt(segmentId, distM, side);
      if (!at) return undefined;
      const away = (other: Vec2) => Math.hypot(at.x - other.x, at.y - other.y);
      if (keepOut.some((area) => away(area) < area.radiusM + radiusM)) return undefined;
      if (taken.some((other) => away(other) < gapM)) return undefined;
      return { id, segmentId, distM, side, ...at };
    };
    let spot: StandingSpot | undefined;
    for (let shiftM = FIRST_SHIFT_M; !spot && shiftM <= reachM; shiftM += SHIFT_STEP_M)
      spot =
        spotAt(stopM + shiftM, 1) ??
        spotAt(stopM + shiftM, -1) ??
        spotAt(stopM - shiftM, 1) ??
        spotAt(stopM - shiftM, -1);
    if (!spot) throw new Error(`No room beside the road for ${id}`);
    taken.push(spot);
  }
  return taken;
}
