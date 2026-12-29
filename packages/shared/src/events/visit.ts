import type { NetPos } from '../network/position.ts';
import { AUTOPILOT_DECEL_MPS2, AUTOPILOT_STOP_WINDOW_M, BRAKE_SHARE } from '../ride/autopilot.ts';
import { SPEED_SCALE } from '../ride/motorbike.ts';
import { requireRange } from '../sim/validate.ts';
import { roadsideSpotAhead, roadsideSpotNear } from './roadside.ts';
import type { RoadsideEventSpot } from './roadside.ts';

/** Anybody slower than this can turn to a stall, a shop or a stop right beside them. */
export const VISIT_MAX_KMH = 15;

/** Close enough to talk to whoever waits there. */
const HERE_M = 16;
/** Time to read the button and to make up one's mind. */
const NOTICE_S = 6;
const NOTICE_MIN_M = 150;
/** The place itself is not drawn much further away than this. */
const NOTICE_MAX_M = 520;

export interface VisitRider extends NetPos {
  readonly speedMps: number;
  /** What the brakes can do right now; worn ones need more road. */
  readonly brakeMps2: number;
  /** Only whoever holds the handlebar of a bike that runs can bring it to a stop somewhere. */
  readonly canStop: boolean;
}
export interface RoadsideVisit {
  readonly spot: RoadsideEventSpot;
  /** The rider is there already; otherwise the bike still has to ride up to it. */
  readonly here: boolean;
}

/** Road metres to a standstill; the road passes faster than the speed says. */
const stopM = (speedMps: number, decelMps2: number) =>
  (speedMps ** 2 * SPEED_SCALE) / (2 * decelMps2);

/** The place this rider can visit now, for as long as a press still brings the bike there. */
export function roadsideVisitAt(
  spots: readonly RoadsideEventSpot[],
  rider: VisitRider,
  usedIds: readonly string[] = [],
): RoadsideVisit | undefined {
  const { distM, dir, speedMps, brakeMps2, canStop } = rider;
  requireRange('distM', distM, -Infinity);
  requireRange('speedMps', speedMps);
  requireRange('brakeMps2', brakeMps2, Number.MIN_VALUE);

  if (speedMps * 3.6 < VISIT_MAX_KMH) {
    const near = roadsideSpotNear(spots, rider, HERE_M, usedIds);
    if (near) return { spot: near, here: true };
  }
  if (!canStop) return undefined;
  const firstM = Math.min(
    NOTICE_MAX_M,
    Math.max(
      NOTICE_MIN_M,
      stopM(speedMps, AUTOPILOT_DECEL_MPS2) + speedMps * SPEED_SCALE * NOTICE_S,
    ),
  );
  const lastM = Math.max(0, stopM(speedMps, BRAKE_SHARE * brakeMps2) - AUTOPILOT_STOP_WINDOW_M);
  // Looks from the last place to stop at, so one that is too close does not hide the next.
  const from = { ...rider, distM: distM + lastM * dir };
  const ahead = roadsideSpotAhead(spots, from, firstM - lastM, usedIds);
  return ahead && { spot: ahead, here: false };
}
