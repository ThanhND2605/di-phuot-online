import type { River } from './schema.ts';

export function createRiverLookup(
  rivers: readonly River[],
  maxM: number,
): (x: number, y: number) => number | null {
  void rivers;
  void maxM;
  throw new Error('not implemented');
}
