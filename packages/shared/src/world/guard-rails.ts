import type { RoutePointLike } from './route-sampling.ts';

export const GUARD_SAMPLE_M = 5;
export const GUARD_SCAN_M = 6;
export const GUARD_PAD_M = 5;

export type GuardSpan = { fromM: number; toM: number; side: 1 | -1 };

export function guardRailSpans(
  points: readonly RoutePointLike[],
  groundElevM: (x: number, y: number) => number,
  roadHalfWidthM: number,
): GuardSpan[] {
  void points;
  void groundElevM;
  void roadHalfWidthM;
  throw new Error('not implemented');
}
