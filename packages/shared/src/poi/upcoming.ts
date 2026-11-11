/** Closest strictly forward POI; equal distances prefer the smaller lateral offset. */
export function upcomingPoi<T extends { distM: number; offsetM: number }>(
  pois: readonly T[],
  distM: number,
  lookaheadM = 300,
): T | undefined {
  let result: T | undefined;
  for (const poi of pois) {
    const delta = poi.distM - distM;
    if (
      delta > 0 &&
      delta <= lookaheadM &&
      (!result ||
        poi.distM < result.distM ||
        (poi.distM === result.distM && poi.offsetM < result.offsetM))
    )
      result = poi;
  }
  return result;
}
