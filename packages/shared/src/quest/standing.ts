import type { Vec2 } from '../geo/projection.ts';
import type { RoadNetwork } from '../network/schema.ts';
import { roadIndex } from '../poi/building-geometry.ts';
import { createRoadCentreline } from '../world/road-surface.ts';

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
export interface StandingSpot extends Vec2 {
  readonly id: string;
  readonly segmentId: string;
  readonly distM: number;
  /** 1 is the right of somebody riding towards increasing distance. */
  readonly side: Side;
  /** Looks at the road; clockwise from north. */
  readonly headingRad: number;
}

/** Past the reach of a bike on the asphalt, on the flat strip before the slope starts. */
export const STANDING = { lateralM: 5.9, radiusM: 0.6, gapM: 2.4, reachM: 40 } as const;

const FIRST_SHIFT_M = 4;
const SHIFT_STEP_M = 3;
const END_CLEAR_M = 1;
const ROAD_CLEAR_M = STANDING.lateralM - 0.8;

/** Finds everybody a place beside the road near the stop, seen first by riders who arrive. */
export function standingSpots({
  network,
  people,
  keepOut,
  hasRail,
}: StandingInput): StandingSpot[] {
  const roadsNear = roadIndex(network.segments);
  const { lateralM, radiusM, gapM, reachM } = STANDING;
  const nearestRoadM = ({ x, y }: Vec2): number => {
    let nearest = Infinity;
    const area = {
      minX: x - lateralM,
      maxX: x + lateralM,
      minY: y - lateralM,
      maxY: y + lateralM,
    };
    for (const [a, b] of roadsNear(area)) {
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const along = ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1);
      const t = Math.max(0, Math.min(1, along));
      nearest = Math.min(nearest, Math.hypot(x - a.x - t * dx, y - a.y - t * dy));
    }
    return nearest;
  };

  const taken: StandingSpot[] = [];
  for (const { id, segmentId, stopM } of people) {
    const segment = network.segments.find((entry) => entry.id === segmentId);
    if (!segment) throw new RangeError(`Unknown segment: ${segmentId}`);
    const line = createRoadCentreline(segment.points);
    const spotAt = (distM: number, side: Side): StandingSpot | undefined => {
      if (distM < END_CLEAR_M || distM > segment.lengthM - END_CLEAR_M) return undefined;
      if ([-1, 0, 1].some((d) => hasRail(segmentId, distM + d, side))) return undefined;
      const road = line.at(distM);
      const at = {
        x: road.x + Math.cos(road.headingRad) * lateralM * side,
        y: road.y - Math.sin(road.headingRad) * lateralM * side,
      };
      const away = (other: Vec2) => Math.hypot(at.x - other.x, at.y - other.y);
      if (keepOut.some((area) => away(area) < area.radiusM + radiusM)) return undefined;
      if (taken.some((other) => away(other) < gapM)) return undefined;
      if (nearestRoadM(at) < ROAD_CLEAR_M) return undefined;
      return {
        id,
        segmentId,
        distM,
        side,
        ...at,
        headingRad: road.headingRad - (side * Math.PI) / 2,
      };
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
