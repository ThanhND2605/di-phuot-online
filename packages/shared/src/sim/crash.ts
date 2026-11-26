import type { DifficultyParams, FaultId, InjuryLevel, SimState } from './types.ts';

export type CrashTier = 'light' | 'scrape' | 'heavy';

export const INJURY_MAX_STAMINA: Record<InjuryLevel, number> = {
  none: 100,
  injured: 70,
  severe: 40,
};

export const INJURY_MAX_SPEED_KMH: Record<InjuryLevel, number> = {
  none: Infinity,
  injured: 45,
  severe: 25,
};

export function crashTier(impactKmh: number): CrashTier {
  void impactKmh;
  throw new Error('not implemented');
}

export function applyCrash(
  state: SimState,
  impactKmh: number,
  difficulty: DifficultyParams,
): { state: SimState; tier: CrashTier; newFault: FaultId | null; recoverMin: number } {
  void state;
  void impactKmh;
  void difficulty;
  throw new Error('not implemented');
}

export function treatInjury(level: InjuryLevel): InjuryLevel {
  void level;
  throw new Error('not implemented');
}

export function healOvernight(level: InjuryLevel): InjuryLevel {
  void level;
  throw new Error('not implemented');
}
