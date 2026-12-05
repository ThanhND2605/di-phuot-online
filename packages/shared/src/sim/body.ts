import { clamp } from '../math/clamp.ts';
import { INJURY_MAX_SPEED_KMH, INJURY_MAX_STAMINA } from './crash.ts';
import { isNight } from './resources.ts';
import { SIM_CONSTANTS, TIME_SCALE } from './types.ts';
import type { Activity, DifficultyParams, RideLimits, SimInput, SimState } from './types.ts';
import { requireRange, validateInput } from './validate.ts';

// tại sao: các mức cơ thể là phần trăm, thời gian hao hụt tính theo giờ game.
const MAX_METER = 100;
const SECONDS_PER_HOUR = 3600;
// tại sao: ngủ tám giờ hồi đầy; nghỉ ngắn hồi nhanh hơn nhưng vẫn tiêu hao no/nước bình thường.
const STAMINA_PER_HOUR: Record<Activity, number> = {
  riding: -6,
  idle: -1,
  resting: 15,
  sleeping: 12.5,
};
const SATIETY_LOSS_PER_HOUR = 8;
const HYDRATION_LOSS_PER_HOUR = 12;
const SLEEP_CONSUMPTION_FACTOR = 0.5;
// tại sao: mưa, đêm và thiếu dinh dưỡng làm tăng riêng mức giảm thể lực.
const RAIN_PENALTY = 1.5;
const NIGHT_PENALTY = 1.25;
const LOW_NUTRITION_THRESHOLD = 30;
const LOW_NUTRITION_PENALTY = 1.5;
const SPECIALTY_BONUS = 1.5;
// tại sao: mệt bắt đầu rung tay lái ở 30%, mờ mắt ở 20%.
const SHAKE_THRESHOLD = 30;
const BLUR_THRESHOLD = 20;
// tại sao: xe hỏng vẫn chạy chậm, phanh mất lực còn một nửa hiệu quả.
const FLAT_TYRE_SPEED_KMH = 10;
const OVERHEAT_SPEED_KMH = 25;
const FADED_BRAKE_FACTOR = 0.5;

function validateBody(state: SimState): void {
  for (const meter of ['stamina', 'satiety', 'hydration'] as const) {
    requireRange(meter, state[meter], 0, MAX_METER);
  }
}

export function applyBody(
  state: SimState,
  input: SimInput,
  difficulty: DifficultyParams,
): { state: SimState; exhausted: boolean } {
  validateInput(input);
  validateBody(state);
  requireRange('staminaMul', difficulty.staminaMul);
  requireRange('hungerMul', difficulty.hungerMul);
  const night = isNight(state.clockMin);
  const gameH = (input.realDtS * TIME_SCALE) / SECONDS_PER_HOUR;
  let staminaRate = STAMINA_PER_HOUR[input.activity];
  // tại sao: rét chỉ tăng hao thể lực, không làm tăng mức hồi khi nghỉ hoặc ngủ.
  if (staminaRate < 0) {
    staminaRate *=
      difficulty.staminaMul *
      (input.coldStaminaMul ?? 1) *
      (input.raining && !input.hasRaincoat ? RAIN_PENALTY : 1) *
      (night ? NIGHT_PENALTY : 1) *
      (state.satiety < LOW_NUTRITION_THRESHOLD ? LOW_NUTRITION_PENALTY : 1) *
      (state.hydration < LOW_NUTRITION_THRESHOLD ? LOW_NUTRITION_PENALTY : 1) *
      (1 + input.roadRoughness);
  }
  const nutritionH =
    gameH * difficulty.hungerMul * (input.activity === 'sleeping' ? SLEEP_CONSUMPTION_FACTOR : 1);
  // tại sao: nghỉ ngơi chỉ hồi tới trần chấn thương, chưa chữa được chấn thương.
  const stamina = clamp(
    state.stamina + staminaRate * gameH,
    0,
    INJURY_MAX_STAMINA[state.injury ?? 'none'],
  );
  return {
    state: {
      ...state,
      stamina,
      satiety: clamp(state.satiety - SATIETY_LOSS_PER_HOUR * nutritionH, 0, MAX_METER),
      hydration: clamp(state.hydration - HYDRATION_LOSS_PER_HOUR * nutritionH, 0, MAX_METER),
    },
    exhausted: state.stamina > 0 && stamina === 0,
  };
}

export function eat(
  state: SimState,
  food: { satiety: number; hydration: number; stamina: number; specialty: boolean },
): SimState {
  validateBody(state);
  for (const meter of ['stamina', 'satiety', 'hydration'] as const)
    requireRange(meter, food[meter]);
  const bonus = food.specialty ? SPECIALTY_BONUS : 1;
  return {
    ...state,
    stamina: clamp(
      state.stamina + food.stamina * bonus,
      0,
      INJURY_MAX_STAMINA[state.injury ?? 'none'],
    ),
    satiety: clamp(state.satiety + food.satiety * bonus, 0, MAX_METER),
    hydration: clamp(state.hydration + food.hydration * bonus, 0, MAX_METER),
  };
}

export function rideLimits(state: SimState): RideLimits {
  requireRange('stamina', state.stamina, 0, MAX_METER);
  requireRange('fuelL', state.fuelL, 0, SIM_CONSTANTS.tankL);
  let maxSpeedKmh = state.fuelL === 0 ? SIM_CONSTANTS.pushSpeedKmh : Infinity;
  if (state.faults.includes('brokenChain'))
    maxSpeedKmh = Math.min(maxSpeedKmh, SIM_CONSTANTS.pushSpeedKmh);
  if (state.faults.includes('flatTyre')) maxSpeedKmh = Math.min(maxSpeedKmh, FLAT_TYRE_SPEED_KMH);
  if (state.faults.includes('overheat')) maxSpeedKmh = Math.min(maxSpeedKmh, OVERHEAT_SPEED_KMH);
  return {
    maxSpeedKmh: Math.min(maxSpeedKmh, INJURY_MAX_SPEED_KMH[state.injury ?? 'none']),
    brakeMul: state.faults.includes('brakeFade') ? FADED_BRAKE_FACTOR : 1,
    steerShake: clamp((SHAKE_THRESHOLD - state.stamina) / SHAKE_THRESHOLD, 0, 1),
    visionBlur: clamp((BLUR_THRESHOLD - state.stamina) / BLUR_THRESHOLD, 0, 1),
  };
}
