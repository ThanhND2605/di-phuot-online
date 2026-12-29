/**
 * Where the thumb stands on the pad: -1 is full left, 1 is full right.
 * Measured from the middle of the pad, so a touch anywhere on it steers right away.
 */
export function steerPadValue(thumbX: number, centreX: number, travelPx: number): number {
  // Also catches NaN: a pad without a size must hold the handlebar straight.
  if (!(travelPx > 0)) return 0;
  return Math.max(-1, Math.min(1, (thumbX - centreX) / travelPx));
}
