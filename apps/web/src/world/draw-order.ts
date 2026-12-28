/**
 * Solid layers from near to far, so that what is hidden is thrown away before it is painted. The
 * renderer sorts by material first and would paint the sky and the hills behind everything.
 * Layers that are not listed stay at 0: riders, houses, trees and the rest of the foreground.
 */
export const DRAW_ORDER = { road: 1, ground: 2, peaks: 3, sky: 4 } as const;
