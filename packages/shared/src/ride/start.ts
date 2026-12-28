import type { RoadNetwork } from '../network/schema.ts';
import { initSteerRide, type SteerRideState } from './steer-ride.ts';

/** Middle of the rider's own half of the road, like the lane of the vehicles. */
export const RIDE_LANE_M = 1.6;

/** Where a trip begins: at rest in the right lane, with the odometer at the same kilometre. */
export function startRide(
  network: RoadNetwork,
  { segmentId, distM, dir = 1 }: { segmentId: string; distM: number; dir?: 1 | -1 },
): SteerRideState {
  const road = network.segments.find((segment) => segment.id === segmentId);
  if (!road) throw new RangeError(`Unknown segment: ${segmentId}`);
  const onRoadM = Number.isFinite(distM) ? Math.max(0, Math.min(road.lengthM, distM)) : 0;
  return initSteerRide(network, {
    segmentId,
    distM: onRoadM,
    dir,
    odometerM: onRoadM,
    lateralM: RIDE_LANE_M,
    speedMps: 0,
    leanRad: 0,
  });
}
