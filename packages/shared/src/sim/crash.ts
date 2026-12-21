import { clamp } from '../math/clamp.ts';
import { nextRandom } from './bike.ts';
import type { DifficultyParams, FaultId, InjuryLevel, SimState } from './types.ts';
import { requireRange } from './validate.ts';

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
  requireRange('impactKmh', impactKmh);
  if (impactKmh < 15) return 'light';
  return impactKmh <= 35 ? 'scrape' : 'heavy';
}

// tại sao: cùng một mức ngã luôn gây cùng hao mòn và thời gian dựng xe trong game.
const CRASH_EFFECTS = {
  light: { wear: 3, stamina: 0, recoverMin: 2 },
  scrape: { wear: 10, stamina: 10, recoverMin: 5 },
  heavy: { wear: 25, stamina: 20, recoverMin: 15 },
} as const;
// tại sao: chỉ ba lỗi do va chạm; thứ tự cố định để chọn lỗi tất định theo seed.
const CRASH_FAULTS: readonly FaultId[] = ['flatTyre', 'brakeFade', 'brokenChain'];

// tại sao: hai người chịu cùng chấn thương nhưng chỉ người lái mô phỏng hỏng xe và RNG.
export function applyCrashBody(
  state: SimState,
  tier: CrashTier,
): { state: SimState; recoverMin: number } {
  if (tier !== 'light' && tier !== 'scrape' && tier !== 'heavy') {
    throw new RangeError('Invalid crash tier');
  }
  requireRange('stamina', state.stamina, 0, 100);
  requireRange('clockMin', state.clockMin);
  const effect = CRASH_EFFECTS[tier];
  const previousInjury = state.injury ?? 'none';
  const injury =
    tier === 'heavy' ? (previousInjury === 'none' ? 'injured' : 'severe') : previousInjury;
  return {
    state: {
      ...state,
      // tại sao: save cũ thiếu injury phải giữ nguyên hình dạng nếu mức không đổi.
      ...(injury !== previousInjury ? { injury } : {}),
      stamina: clamp(state.stamina - effect.stamina, 0, INJURY_MAX_STAMINA[injury]),
      clockMin: state.clockMin + effect.recoverMin,
    },
    recoverMin: effect.recoverMin,
  };
}

export function applyCrash(
  state: SimState,
  impactKmh: number,
  difficulty: DifficultyParams,
): { state: SimState; tier: CrashTier; newFault: FaultId | null; recoverMin: number } {
  const tier = crashTier(impactKmh);
  requireRange('wearMul', difficulty.wearMul);
  requireRange('failureMul', difficulty.failureMul);
  requireRange('stamina', state.stamina, 0, 100);
  requireRange('clockMin', state.clockMin);
  const effect = CRASH_EFFECTS[tier];
  const bike = { ...state.bike };
  for (const part of ['tyre', 'brake', 'chain', 'oil'] as const) {
    requireRange(part, bike[part], 0, 100);
    bike[part] = clamp(bike[part] - effect.wear * difficulty.wearMul, 0, 100);
  }

  const body = applyCrashBody(state, tier);
  let rngSeed = state.rngSeed;
  let newFault: FaultId | null = null;
  const candidates = CRASH_FAULTS.filter((fault) => !state.faults.includes(fault));
  if (tier !== 'light' && difficulty.failuresEnabled && candidates.length > 0) {
    let causesFault = tier === 'heavy';
    if (tier === 'scrape') {
      const draw = nextRandom(rngSeed);
      rngSeed = draw.seed;
      causesFault = draw.value < Math.min(1, 0.35 * difficulty.failureMul);
    }
    if (causesFault) {
      // tại sao: rút riêng để chọn đều trong các lỗi chưa có, không tạo lỗi trùng.
      const draw = nextRandom(rngSeed);
      rngSeed = draw.seed;
      newFault = candidates[Math.floor(draw.value * candidates.length)] ?? null;
    }
  }

  return {
    state: {
      ...body.state,
      bike,
      faults: newFault === null ? state.faults : [...state.faults, newFault],
      rngSeed,
    },
    tier,
    newFault,
    recoverMin: body.recoverMin,
  };
}

export function treatInjury(level: InjuryLevel): InjuryLevel {
  return level === 'severe' ? 'injured' : 'none';
}

export function healOvernight(level: InjuryLevel): InjuryLevel {
  return treatInjury(level);
}
