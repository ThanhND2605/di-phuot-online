import { advance, junctionAhead } from '../network/position.ts';
import type { ChooseExit, NetPos } from '../network/position.ts';
import type { RoadNetwork } from '../network/schema.ts';
import { HERD_HALF_ALONG_M } from '../life/crossing.ts';
import { AUTOPILOT_LOOKAHEAD_M, AUTOPILOT_STOP_WINDOW_M, pathAhead } from './autopilot.ts';
import type { AutopilotHold } from './autopilot.ts';
import { preferSameSegment } from './network-ride.ts';

/** Room left in front of the animals. Near enough that a waiting herd sets off. */
const HERD_LINE_M = 10 + HERD_HALF_ALONG_M;
/** Half the bike plus the gap to the tail in front. */
const TAIL_GAP_M = 5;
const PASSED_M = 2;
/** Where to wait for others to clear a junction, and from how far away they count. */
const JUNCTION_LINE_M = 12;
const GIVE_WAY_M = 60;
const COMING_OUT_M = 25;
const STANDING_MPS = 0.1;

export interface NearVehicle {
  readonly at: NetPos;
  readonly speedMps: number;
  readonly halfLengthM: number;
}
export interface AutopilotSurroundings {
  holds: AutopilotHold[];
  oncomingM?: number;
}

/**
 * Vehicles do not look out for a rider who crosses their path at a junction, so the rider waits:
 * for everybody when turning off, else only for those already coming out of a side road.
 */
function junctionHold(
  network: RoadNetwork,
  rider: NetPos,
  vehicles: readonly NearVehicle[],
  choose: ChooseExit,
): AutopilotHold | null {
  const ahead = junctionAhead(network, rider, AUTOPILOT_LOOKAHEAD_M);
  const exit = ahead && choose(ahead.exits);
  if (!ahead || !exit) return null;
  const junction = network.junctions.find(({ id }) => id === ahead.junctionId);
  const turnsOff = exit.segmentId !== rider.segmentId;
  const inTheWay = vehicles.some(({ at, halfLengthM }) => {
    const own = at.segmentId === rider.segmentId;
    if (own && (at.dir === rider.dir || !turnsOff)) return false;
    return junction?.attachments.some(({ segmentId, distM }) => {
      if (segmentId !== at.segmentId) return false;
      const toM = (distM - at.distM) * at.dir;
      // Its tail still fills the junction for a moment after its middle has left.
      return toM > -halfLengthM - PASSED_M && toM < (turnsOff ? GIVE_WAY_M : COMING_OUT_M);
    });
  });
  if (!inTheWay) return null;
  const { segmentId, distM, dir } = rider;
  return {
    segmentId,
    distM: distM + dir * (ahead.distanceM - JUNCTION_LINE_M),
    speedMps: 0,
    cause: 'vehicle',
  };
}

/** Turns the herds and vehicles on the way into lines to stop at and a gap to keep right for. */
export function autopilotSurroundings(
  network: RoadNetwork,
  rider: NetPos,
  herds: readonly { readonly segmentId: string; readonly distM: number }[],
  vehicles: readonly NearVehicle[],
  choose?: ChooseExit,
): AutopilotSurroundings {
  const holds: AutopilotHold[] = [];
  let oncomingM = Infinity;
  for (const herd of herds) {
    const reachM = AUTOPILOT_LOOKAHEAD_M + HERD_LINE_M;
    const path = pathAhead(network, rider, herd, { reachM, pastM: 0, choose });
    if (!path) continue;
    const lineM = Math.min(HERD_LINE_M, path.onRoadM);
    const { segmentId, distM } = herd;
    holds.push({ segmentId, distM: distM - path.dir * lineM, speedMps: 0, cause: 'herd' });
  }
  for (const { at, speedMps, halfLengthM } of vehicles) {
    const reachM = AUTOPILOT_LOOKAHEAD_M;
    const path = pathAhead(network, rider, at, { reachM, pastM: halfLengthM + PASSED_M, choose });
    if (!path) continue;
    if (path.dir !== at.dir) {
      oncomingM = Math.min(oncomingM, Math.max(0, path.distanceM - halfLengthM));
    } else if (path.distanceM > 0) {
      const lineM = Math.min(halfLengthM + TAIL_GAP_M, path.onRoadM);
      const { segmentId, distM } = at;
      const parked =
        speedMps < STANDING_MPS && advance(network, at, AUTOPILOT_STOP_WINDOW_M).blocked;
      holds.push({
        segmentId,
        distM: distM - path.dir * lineM,
        speedMps,
        cause: 'vehicle',
        ...(parked ? { parked } : {}),
      });
    }
  }
  const giveWay = junctionHold(
    network,
    rider,
    vehicles,
    choose ?? preferSameSegment(rider.segmentId),
  );
  if (giveWay) holds.push(giveWay);
  return oncomingM === Infinity ? { holds } : { holds, oncomingM };
}
