import { z } from 'zod';

export const HORN_RATE_LIMIT = 3;
export const HORN_RATE_WINDOW_MS = 5000;
export const HORN_FULL_M = 10;
export const HORN_RANGE_M = 150;

export interface HornSignal {
  id: string;
  userId: string;
}

export const HornSignalSchema = z.unknown().transform((): HornSignal => {
  throw new Error('not implemented');
});

export function canHonk(sentAtMs: readonly number[], nowMs: number): boolean {
  void sentAtMs;
  void nowMs;
  throw new Error('not implemented');
}

export function hornGainAt(distanceM: number | null): number {
  void distanceM;
  throw new Error('not implemented');
}
