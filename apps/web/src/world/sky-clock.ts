export const SKY_SNAP_MIN = 1;
export const SKY_TIMELAPSE_TAU_S = 0.75;

export function stepSkyClock(shown: number | undefined, actual: number, dtS: number): number {
  if (!Number.isFinite(dtS) || dtS < 0) {
    throw new RangeError('dtS must be finite and non-negative');
  }
  if (!Number.isFinite(actual)) {
    throw new RangeError('actual must be finite');
  }
  if (shown === undefined || actual - shown <= SKY_SNAP_MIN) return actual;

  // Exponential decay keeps the catch-up speed independent of frame rate and jump size.
  const next = shown + (actual - shown) * -Math.expm1(-dtS / SKY_TIMELAPSE_TAU_S);
  return actual - next <= SKY_SNAP_MIN ? actual : next;
}
