import type { NetPos } from '../network/position.ts';
import type { RoadNetwork } from '../network/schema.ts';
import { obstacleDistanceM } from '../ride/obstacles.ts';
import { HERD_HALF_ALONG_M } from './crossing.ts';
import { besideRoad } from './pose.ts';

/** Middle of the rider's own half of the road, like the lane of the vehicles. */
const LANE_M = 1.6;
/** Half a bike length and a step to walk around it. */
const CLEAR_M = 1.3;
const STEP_M = 2;
const SEARCH_M = 80;
const END_M = 1;

export interface StandingVehicle {
  readonly pose: { readonly x: number; readonly y: number; readonly headingRad: number };
  readonly halfWidthM: number;
  readonly halfLengthM: number;
}

/**
 * Where to pick up the bike after hitting a vehicle: the nearest free place in the rider's own
 * lane, looking first on the side they came from.
 */
export function standUpSpot(
  network: RoadNetwork,
  at: NetPos,
  vehicles: readonly StandingVehicle[],
  herds: readonly { readonly segmentId: string; readonly distM: number }[],
): NetPos & { lateralM: number } {
  const road = network.segments.find((segment) => segment.id === at.segmentId);
  if (!road) throw new RangeError(`Unknown segment: ${at.segmentId}`);
  const free = (distM: number): boolean => {
    const { x, y } = besideRoad(road.points, distM, at.dir * LANE_M);
    return (
      vehicles.every(({ pose, halfWidthM, halfLengthM }) => {
        const { x: vx, y: vy, headingRad } = pose;
        const box = { shape: 'box', kind: 'rock', x: vx, y: vy, headingRad } as const;
        return obstacleDistanceM({ ...box, halfWidthM, halfLengthM }, x, y) >= CLEAR_M;
      }) &&
      herds.every(
        (herd) =>
          herd.segmentId !== road.id ||
          Math.abs(herd.distM - distM) >= HERD_HALF_ALONG_M + 2 * CLEAR_M,
      )
    );
  };
  const inside = (distM: number): number => Math.max(END_M, Math.min(road.lengthM - END_M, distM));
  let distM = inside(at.distM);
  for (let awayM = 0; awayM <= SEARCH_M; awayM += STEP_M) {
    const spots = [inside(at.distM - at.dir * awayM), inside(at.distM + at.dir * awayM)];
    const found = spots.find(free);
    if (found === undefined) continue;
    distM = found;
    break;
  }
  return { segmentId: road.id, distM, dir: at.dir, lateralM: LANE_M };
}
