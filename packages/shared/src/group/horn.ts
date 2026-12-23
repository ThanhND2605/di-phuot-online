import { z } from 'zod';
import { clamp } from '../math/clamp.ts';
import { requireRange } from '../sim/validate.ts';

export const HORN_RATE_LIMIT = 3;
export const HORN_RATE_WINDOW_MS = 5000;
export const HORN_FULL_M = 10;
export const HORN_RANGE_M = 150;

export const HornSignalSchema = z.object({ id: z.uuid(), userId: z.uuid() }).strict();

export type HornSignal = z.infer<typeof HornSignalSchema>;

export function canHonk(sentAtMs: readonly number[], nowMs: number): boolean {
  let count = 0;
  // Future receipts still count so clock rollback cannot bypass the rate limit.
  for (const atMs of sentAtMs) {
    if (atMs > nowMs - HORN_RATE_WINDOW_MS && ++count >= HORN_RATE_LIMIT) return false;
  }
  return true;
}

export function hornGainAt(distanceM: number | null): number {
  if (distanceM === null) return 0;
  requireRange('distanceM', distanceM);
  return clamp((HORN_RANGE_M - distanceM) / (HORN_RANGE_M - HORN_FULL_M), 0, 1);
}
