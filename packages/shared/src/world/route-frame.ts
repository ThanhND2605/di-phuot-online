import { routeHeadingAt } from './route-heading.ts';
import { sampleRouteAt } from './route-sampling.ts';
import type { RoutePointLike } from './route-sampling.ts';

export const ROUTE_FRAME_WINDOW_M = 30;

export interface RouteFrame {
  grade: number;
  curvaturePerM: number;
}

export function routeFrameAt(
  points: readonly RoutePointLike[],
  distM: number,
  windowM = ROUTE_FRAME_WINDOW_M,
): RouteFrame {
  if (!Number.isFinite(distM) || !Number.isFinite(windowM) || windowM <= 0) {
    throw new RangeError('distance must be finite and window must be finite and positive');
  }

  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) throw new RangeError('missing route point');
  // Clamp before sampling so even an overflowing finite distance + half-window is safe.
  const a = sampleRouteAt(points, Math.max(first.distM, Math.min(last.distM, distM - windowM / 2)));
  const b = sampleRouteAt(points, Math.max(first.distM, Math.min(last.distM, distM + windowM / 2)));
  const spanM = b.distM - a.distM;
  if (spanM === 0) return { grade: 0, curvaturePerM: 0 };

  let headingChange = b.headingRad - a.headingRad;
  // A crossing of south must retain the small signed turn; an exact half-turn is positive.
  if (headingChange <= -Math.PI) headingChange += 2 * Math.PI;
  else if (headingChange > Math.PI) headingChange -= 2 * Math.PI;

  const grade = (b.elevM - a.elevM) / spanM;
  const curvaturePerM = headingChange / spanM;
  // Reject unrepresentable geometry instead of passing NaN/Infinity into the ride simulation.
  if (!Number.isFinite(grade) || !Number.isFinite(curvaturePerM)) {
    throw new RangeError('route frame must be finite');
  }
  return { grade, curvaturePerM };
}

/** Preserve the smoothed forward heading used by the rider and camera at bends. */
export function directedSampleAt(points: readonly RoutePointLike[], distM: number, dir: 1 | -1) {
  const point = sampleRouteAt(points, distM);
  const frame = routeFrameAt(points, distM);
  let headingRad = routeHeadingAt(points, distM);
  if (dir === -1) {
    headingRad += Math.PI;
    if (headingRad > Math.PI) headingRad -= 2 * Math.PI;
  }
  return Object.assign(point, {
    headingRad,
    grade: frame.grade * dir,
    curvaturePerM: frame.curvaturePerM * dir,
  });
}

/** Signed offset along travel, clipped by sampleRouteAt at segment endpoints. */
export function sampleAlongDirection(
  points: readonly RoutePointLike[],
  distM: number,
  dir: 1 | -1,
  offsetM: number,
) {
  return sampleRouteAt(points, distM + dir * offsetM);
}
