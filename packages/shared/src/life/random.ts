import { nextRandom } from '../sim/bike.ts';

const UINT32 = 0x100000000;

/** An independent random stream per place, so no result depends on the order places are visited. */
export function placeRandom(seed: number, key: string): () => number {
  if (!Number.isSafeInteger(seed)) throw new RangeError('seed must be a safe integer');
  let state = 0x811c9dc5;
  const mix = (value: number): void => {
    state = Math.imul(state ^ value, 0x01000193) >>> 0;
    state = (state ^ (state >>> 15)) >>> 0;
  };
  mix(seed >>> 0);
  mix(Math.floor(seed / UINT32) >>> 0);
  for (let i = 0; i < key.length; i++) mix(key.charCodeAt(i));
  return () => {
    const roll = nextRandom(state);
    state = roll.seed;
    return roll.value;
  };
}

/** Index drawn in proportion to its weight, or -1 when every weight is zero. */
export function pickWeighted(weights: readonly number[], roll: number): number {
  let left = roll * weights.reduce((sum, weight) => sum + weight, 0);
  let last = -1;
  for (const [i, weight] of weights.entries()) {
    if (weight <= 0) continue;
    last = i;
    left -= weight;
    if (left < 0) return i;
  }
  return last;
}
