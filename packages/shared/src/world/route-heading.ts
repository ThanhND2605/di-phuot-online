import { routePointAt, routeUpperBound } from './route-sampling.ts';
import type { RoutePointLike } from './route-sampling.ts';

function normalize(angle: number): number {
  const wrapped = Math.atan2(Math.sin(angle), Math.cos(angle));
  return wrapped <= -Math.PI ? Math.PI : wrapped;
}

/** Clockwise from north, interpolating vertex bisectors along the shortest angular arc. */
export function routeHeadingAt(points: readonly RoutePointLike[], distM: number): number {
  if (points.length < 2 || !Number.isFinite(distM)) throw new RangeError('invalid heading query');
  const at = (i: number): RoutePointLike => routePointAt(points, i);
  const previous = (i: number): number => {
    let j = i - 1;
    while (j >= 0 && at(j).distM === at(i).distM) j--;
    return j;
  };
  const next = (i: number): number => {
    let j = i + 1;
    while (j < points.length && at(j).distM === at(i).distM) j++;
    return j;
  };
  const segment = (a: number, b: number): number =>
    Math.atan2(at(b).x - at(a).x, at(b).y - at(a).y);
  const vertex = (i: number): number => {
    const p = previous(i);
    const n = next(i);
    if (p < 0 && n >= points.length) return 0;
    if (p < 0) return segment(i, n);
    if (n >= points.length) return segment(p, i);
    const a = segment(p, i);
    return normalize(a + normalize(segment(i, n) - a) / 2);
  };
  if (distM <= at(0).distM) return normalize(vertex(0));
  if (distM >= at(points.length - 1).distM) return normalize(vertex(points.length - 1));
  const end = routeUpperBound(points, distM);
  const start = end - 1;
  const t = (distM - at(start).distM) / (at(end).distM - at(start).distM);
  const a = vertex(start);
  return normalize(a + t * normalize(vertex(end) - a));
}
