// Reject invalid bounds and NaN so fuel, stamina, and lane-offset calculations stay predictable.
export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value) || Number.isNaN(min) || Number.isNaN(max) || min > max) {
    throw new RangeError('clamp requires non-NaN values and min <= max');
  }

  return Math.min(Math.max(value, min), max);
}
