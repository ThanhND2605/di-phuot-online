import type { Vec2 } from '../geo/projection.ts';
import { requireRange } from '../sim/validate.ts';
import { routeHeadingAt } from '../world/route-heading.ts';
import { sampleRouteAt } from '../world/route-sampling.ts';
import type { RoutePointLike } from '../world/route-sampling.ts';
import type { LifeSpawn } from './placement.ts';

const WALK_MPS = 0.8;
const TURN_PAUSE_S = 1.5;

export interface LifePose {
  x: number;
  y: number;
  distM: number;
  /** Clockwise from north. */
  headingRad: number;
  moving: boolean;
}

/** Point beside the road; the smoothed heading keeps a stroll continuous across vertices. */
export function besideRoad(
  points: readonly RoutePointLike[],
  distM: number,
  lateralM: number,
): Vec2 & { roadHeadingRad: number } {
  const road = sampleRouteAt(points, distM);
  const roadHeadingRad = routeHeadingAt(points, distM);
  return {
    x: road.x + lateralM * Math.cos(roadHeadingRad),
    y: road.y - lateralM * Math.sin(roadHeadingRad),
    roadHeadingRad,
  };
}

/** Offset from the rest position and walking direction; 0 while resting at either end. */
function strollAt(spawn: LifeSpawn, timeS: number): { offsetM: number; dir: -1 | 0 | 1 } {
  if (spawn.strollM === 0) return { offsetM: 0, dir: 0 };
  const walkS = (2 * spawn.strollM) / WALK_MPS;
  const halfS = walkS + TURN_PAUSE_S;
  const cycleS = 2 * halfS;
  const at = timeS + spawn.strollPhase * cycleS;
  const t = ((at % cycleS) + cycleS) % cycleS;
  const out = t < halfS;
  const legS = out ? t : t - halfS;
  const sign = out ? 1 : -1;
  if (legS >= walkS) return { offsetM: sign * spawn.strollM, dir: 0 };
  return { offsetM: sign * (legS * WALK_MPS - spawn.strollM), dir: sign };
}

export function lifePoseAt(
  points: readonly RoutePointLike[],
  spawn: LifeSpawn,
  timeS: number,
): LifePose {
  requireRange('timeS', timeS, -Infinity);
  const { offsetM, dir } = strollAt(spawn, timeS);
  const distM = spawn.distM + offsetM;
  const { x, y, roadHeadingRad } = besideRoad(points, distM, spawn.lateralM);
  const headingRad =
    dir === 0
      ? roadHeadingRad - (spawn.side * Math.PI) / 2
      : roadHeadingRad + (dir === 1 ? 0 : Math.PI);
  return {
    x,
    y,
    distM,
    headingRad: Math.atan2(Math.sin(headingRad), Math.cos(headingRad)),
    moving: dir !== 0,
  };
}
