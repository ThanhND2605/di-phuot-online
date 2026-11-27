import { cliffAhead, STEER_SHOULDER_M } from '../ride/steer-ride.ts';
import { routeHeadingAt } from './route-heading.ts';
import { routePointAt, sampleRouteAt, type RoutePointLike } from './route-sampling.ts';

export const GUARD_SAMPLE_M = 5;
export const GUARD_SCAN_M = 6;
export const GUARD_PAD_M = 5;

export type GuardSpan = { fromM: number; toM: number; side: 1 | -1 };

export function guardRailSpans(
  points: readonly RoutePointLike[],
  groundElevM: (x: number, y: number) => number,
  roadHalfWidthM: number,
): GuardSpan[] {
  if (!Number.isFinite(roadHalfWidthM) || roadHalfWidthM <= 0) {
    throw new RangeError('Invalid guard road width');
  }
  const length = routePointAt(points, points.length - 1).distM;
  if (!Number.isFinite(length) || length < 0) throw new RangeError('Invalid guard route length');
  const shoulder = roadHalfWidthM + STEER_SHOULDER_M;
  const spans: GuardSpan[] = [];
  for (const side of [-1, 1] as const) {
    let run: GuardSpan | null = null;
    const finishRun = () => {
      if (run === null) return;
      const padded = {
        side,
        fromM: Math.max(0, run.fromM - GUARD_PAD_M),
        toM: Math.min(length, run.toM + GUARD_PAD_M),
      };
      const previous = spans[spans.length - 1];
      if (previous?.side === side && previous.toM >= padded.fromM) {
        previous.toM = Math.max(previous.toM, padded.toM);
      } else {
        spans.push(padded);
      }
      run = null;
    };
    for (let s = 0; ; s = Math.min(length, s + GUARD_SAMPLE_M)) {
      const point = sampleRouteAt(points, s);
      const heading = routeHeadingAt(points, s);
      const guarded = cliffAhead(
        groundElevM,
        point.x + side * shoulder * Math.cos(heading),
        point.y - side * shoulder * Math.sin(heading),
        heading + (side * Math.PI) / 2,
        GUARD_SCAN_M,
      );
      if (guarded !== null) {
        if (run === null) run = { side, fromM: s, toM: s };
        else run.toM = s;
      } else {
        finishRun();
      }
      // Include the endpoint once, even when the last interval is shorter than a sample.
      if (s === length) break;
    }
    finishRun();
  }
  return spans;
}
