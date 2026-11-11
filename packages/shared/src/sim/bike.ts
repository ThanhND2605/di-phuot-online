import { clamp } from '../math/clamp.ts';
import { spend } from './resources.ts';
import type { DifficultyParams, FaultId, PartId, SimInput, SimResult, SimState } from './types.ts';
import { requireMoney, requireRange, validateInput } from './validate.ts';

// tại sao: hao mòn tính theo km và tình trạng biểu diễn bằng phần trăm.
const METERS_PER_KM = 1000;
const MAX_CONDITION = 100;
const WEAR_PER_KM = { tyre: 0.1, brake: 0.05, chain: 0.08, oil: 0.15 } as const;
// tại sao: phanh gấp khi xuống dốc tăng hao mòn và nguy cơ mất phanh.
const BRAKING_WEAR_PER_KM = 1;
const DOWNHILL_FACTOR = 10;
// tại sao: tình trạng về 0 làm nguy cơ gấp bốn lần so với xe mới.
const BASE_FAILURE_PER_KM = 0.0015;
const CONDITION_RISK_FACTOR = 3;
// tại sao: bộ vá chỉ phục hồi đủ đi tiếp, tiệm sửa phục hồi hoàn toàn.
const KIT_CONDITION_FLOOR = 50;
// tại sao: thứ tự cố định giữ luồng RNG và thứ tự lỗi tất định.
const PART_FAULT_PAIRS: readonly (readonly [PartId, FaultId])[] = [
  ['tyre', 'flatTyre'],
  ['brake', 'brakeFade'],
  ['chain', 'brokenChain'],
  ['oil', 'overheat'],
];
const FAULT_PART: Record<FaultId, PartId> = {
  flatTyre: 'tyre',
  brakeFade: 'brake',
  brokenChain: 'chain',
  overheat: 'oil',
};
// tại sao: các hằng trộn bit của mulberry32 (bryc) phải giữ nguyên để tiếp nối đúng stream uint32.
const RNG_INCREMENT = 0x6d2b79f5;
const UINT32_SIZE = 0x100000000;
const RNG_FIRST_SHIFT = 15;
const RNG_SECOND_SHIFT = 7;
const RNG_FINAL_SHIFT = 14;
const RNG_SECOND_MASK = 61;

export function nextRandom(seed: number): { value: number; seed: number } {
  requireRange('seed', seed, 0, UINT32_SIZE - 1);
  if (!Number.isInteger(seed)) throw new RangeError('seed must be uint32');
  const nextSeed = (seed + RNG_INCREMENT) >>> 0;
  let t = Math.imul(nextSeed ^ (nextSeed >>> RNG_FIRST_SHIFT), nextSeed | 1);
  t ^= t + Math.imul(t ^ (t >>> RNG_SECOND_SHIFT), t | RNG_SECOND_MASK);
  return { value: ((t ^ (t >>> RNG_FINAL_SHIFT)) >>> 0) / UINT32_SIZE, seed: nextSeed };
}

export function failureProbability(
  part: PartId,
  condition: number,
  distanceKm: number,
  brake: number,
  grade: number,
  difficulty: DifficultyParams,
): number {
  requireRange('condition', condition, 0, MAX_CONDITION);
  requireRange('distanceKm', distanceKm);
  requireRange('brake', brake, 0, 1);
  requireRange('grade', grade, -Infinity);
  requireRange('failureMul', difficulty.failureMul);
  if (distanceKm === 0) return 0;
  const pKm =
    BASE_FAILURE_PER_KM *
    difficulty.failureMul *
    (1 + CONDITION_RISK_FACTOR * (1 - condition / MAX_CONDITION)) *
    (part === 'brake' ? 1 + DOWNHILL_FACTOR * brake * Math.max(0, -grade) : 1);
  // tại sao: kẹp nguy cơ mỗi km để tránh lũy thừa phân số của cơ số âm khi nguy cơ vượt 1.
  return clamp(1 - (1 - clamp(pKm, 0, 1)) ** distanceKm, 0, 1);
}

export function applyWear(
  state: SimState,
  input: SimInput,
  difficulty: DifficultyParams,
): SimState {
  validateInput(input);
  requireRange('wearMul', difficulty.wearMul);
  const bike = { ...state.bike };
  const distance = (input.distanceM / METERS_PER_KM) * difficulty.wearMul;
  for (const [part] of PART_FAULT_PAIRS) {
    requireRange(part, bike[part], 0, MAX_CONDITION);
    const rate =
      WEAR_PER_KM[part] +
      (part === 'brake'
        ? BRAKING_WEAR_PER_KM * input.brake * (1 + DOWNHILL_FACTOR * Math.max(0, -input.grade))
        : 0);
    bike[part] = clamp(bike[part] - distance * rate, 0, MAX_CONDITION);
  }
  return { ...state, bike };
}

export function rollFailures(
  state: SimState,
  input: SimInput,
  difficulty: DifficultyParams,
): { state: SimState; newFaults: FaultId[] } {
  validateInput(input);
  const newFaults: FaultId[] = [];
  let rngSeed = state.rngSeed;
  if (difficulty.failuresEnabled && input.distanceM > 0) {
    for (const [part, fault] of PART_FAULT_PAIRS) {
      if (state.faults.includes(fault)) continue;
      const probability = failureProbability(
        part,
        state.bike[part],
        input.distanceM / METERS_PER_KM,
        input.brake,
        input.grade,
        difficulty,
      );
      const draw = nextRandom(rngSeed);
      rngSeed = draw.seed;
      if (draw.value < probability) newFaults.push(fault);
    }
  }
  return { state: { ...state, faults: [...state.faults, ...newFaults], rngSeed }, newFaults };
}

export function repairWithKit(state: SimState, fault: FaultId): SimResult {
  if (!state.faults.includes(fault)) return { ok: false, reason: 'notFaulted' };
  const part = FAULT_PART[fault];
  requireRange(part, state.bike[part], 0, MAX_CONDITION);
  return {
    ok: true,
    state: {
      ...state,
      bike: { ...state.bike, [part]: Math.max(state.bike[part], KIT_CONDITION_FLOOR) },
      faults: state.faults.filter((entry) => entry !== fault),
    },
  };
}

export function repairAtShop(state: SimState, fault: FaultId, priceVnd: number): SimResult {
  requireMoney('priceVnd', priceVnd);
  if (!state.faults.includes(fault)) return { ok: false, reason: 'notFaulted' };
  const paid = spend(state, priceVnd);
  if (!paid.ok) return paid;
  return {
    ok: true,
    state: {
      ...paid.state,
      bike: { ...state.bike, [FAULT_PART[fault]]: MAX_CONDITION },
      faults: state.faults.filter((entry) => entry !== fault),
    },
  };
}
