import { eat } from '../sim/body.ts';
import { healOvernight } from '../sim/crash.ts';
import { fuelUsedL, minutesUntil, spend } from '../sim/resources.ts';
import { stepSim } from '../sim/step.ts';
import { TIME_SCALE } from '../sim/types.ts';
import type { DifficultyParams, SimEvent, SimInput, SimResult, SimState } from '../sim/types.ts';
import { requireRange } from '../sim/validate.ts';

// tại sao: chỉ gợi ý POI đủ gần dọc tuyến để người chơi có thể ghé ngay.
const POI_RADIUS_M = 80;
// tại sao: điểm dừng chính có vùng tương tác rộng hơn POI nhỏ.
const STOP_RADIUS_M = 200;
// tại sao: 40 km/h là tốc độ hành trình tiết kiệm xăng theo hợp đồng mô phỏng.
const TRAVEL_SPEED_KMH = 40;
// tại sao: bước 250 m cập nhật độ dốc và phát hiện sự cố dọc chuyến đi nhanh.
const TRAVEL_STEP_M = 250;
// tại sao: homestay mặc định cho ngủ tới 06:00 để tiếp tục hành trình ban ngày.
const WAKE_MINUTE_OF_DAY = 6 * 60;

export type AlongRoute = { distM: number; offsetM: number };

export function nearestPoi<T extends AlongRoute>(
  pois: readonly T[],
  distM: number,
  maxAlongM = POI_RADIUS_M,
): T | undefined {
  let nearest: T | undefined;
  let nearestDelta = Infinity;
  for (const poi of pois) {
    const delta = Math.abs(poi.distM - distM);
    if (
      delta <= maxAlongM &&
      (delta < nearestDelta ||
        (delta === nearestDelta && nearest !== undefined && poi.offsetM < nearest.offsetM))
    ) {
      nearest = poi;
      nearestDelta = delta;
    }
  }
  return nearest;
}

export function stopAt<T extends { distM: number }>(
  stops: readonly T[],
  distM: number,
  radiusM = STOP_RADIUS_M,
): T | undefined {
  let nearest: T | undefined;
  let nearestDelta = Infinity;
  for (const stop of stops) {
    const delta = Math.abs(stop.distM - distM);
    if (delta <= radiusM && delta < nearestDelta) {
      nearest = stop;
      nearestDelta = delta;
    }
  }
  return nearest;
}

export function nextStop<T extends { distM: number }>(
  stops: readonly T[],
  distM: number,
  radiusM = STOP_RADIUS_M,
): T | undefined {
  return stops.find((stop) => stop.distM > distM + radiusM);
}

export interface MealItem {
  priceVnd: number;
  satiety: number;
  hydration: number;
  stamina: number;
  specialty: boolean;
}

export function buyMeal(state: SimState, item: MealItem): SimResult {
  const paid = spend(state, item.priceVnd);
  if (!paid.ok) return paid;
  return { ok: true, state: eat(paid.state, item) };
}

export function stayOvernight(
  state: SimState,
  priceVnd: number,
  difficulty: DifficultyParams,
  wakeMinuteOfDay = WAKE_MINUTE_OF_DAY,
): SimResult {
  const paid = spend(state, priceVnd);
  if (!paid.ok) return paid;
  const minutes = minutesUntil(state.clockMin, wakeMinuteOfDay);
  // tại sao: ngủ hồi theo trần cũ rồi mới chữa một mức, không cộng thể lực lần nữa.
  const slept = stepSim(paid.state, stationaryInput(minutes, 'sleeping'), difficulty).state;
  const injury = healOvernight(slept.injury ?? 'none');
  return {
    ok: true,
    state: injury !== (slept.injury ?? 'none') ? { ...slept, injury } : slept,
  };
}

export function restBreak(
  state: SimState,
  minutes: number,
  difficulty: DifficultyParams,
): SimState {
  return stepSim(state, stationaryInput(minutes, 'resting'), difficulty).state;
}

export type FastTravelResult =
  | { ok: true; state: SimState; arrivedM: number; events: SimEvent[]; interrupted: boolean }
  | {
      ok: false;
      reason: 'notAllowed' | 'backward' | 'bikeFaulted' | 'exhausted' | 'insufficientFuel';
    };

export function fastTravel(
  state: SimState,
  fromM: number,
  toM: number,
  points: readonly { distM: number; elevM: number }[],
  difficulty: DifficultyParams,
  opts?: { speedKmh?: number; stepM?: number; loadKg?: number },
): FastTravelResult {
  if (!difficulty.fastTravel) return { ok: false, reason: 'notAllowed' };
  if (toM <= fromM) return { ok: false, reason: 'backward' };
  if (state.faults.length > 0) return { ok: false, reason: 'bikeFaulted' };
  if (state.stamina <= 0) return { ok: false, reason: 'exhausted' };
  requireRange('fromM', fromM);
  requireRange('toM', toM);
  const { speedKmh = TRAVEL_SPEED_KMH, stepM = TRAVEL_STEP_M, loadKg = 0 } = opts ?? {};
  requireRange('speedKmh', speedKmh);
  requireRange('stepM', stepM);
  requireRange('loadKg', loadKg);
  if (speedKmh === 0 || stepM === 0) throw new RangeError('speedKmh and stepM must be positive');
  const stepCount = Math.ceil((toM - fromM) / stepM);
  if (!Number.isSafeInteger(stepCount)) throw new RangeError('Invalid travel step count');
  if (points.length === 0) throw new RangeError('Missing route points');
  for (const [i, point] of points.entries()) {
    requireRange('distM', point.distM);
    requireRange('elevM', point.elevM, -Infinity);
    const previous = points[i - 1];
    if (previous !== undefined && point.distM <= previous.distM) {
      throw new RangeError('Route distances must be strictly increasing');
    }
  }

  const inputAt = (index: number): SimInput => {
    const startM = fromM + index * stepM;
    const endM = index === stepCount - 1 ? toM : Math.min(toM, fromM + (index + 1) * stepM);
    const distanceM = endM - startM;
    if (distanceM <= 0) throw new RangeError('Travel step must advance along the route');
    return {
      realDtS: distanceM / (speedKmh / 3.6) / TIME_SCALE,
      distanceM,
      speedKmh,
      grade: (elevationAt(points, endM) - elevationAt(points, startM)) / distanceM,
      loadKg,
      brake: 0,
      roadRoughness: 0,
      raining: false,
      hasRaincoat: false,
      activity: 'riding',
    };
  };

  if (difficulty.fuelCanRunOut) {
    let totalFuelL = 0;
    for (let i = 0; i < stepCount; i += 1) totalFuelL += fuelUsedL(inputAt(i), difficulty);
    if (totalFuelL > state.fuelL) return { ok: false, reason: 'insufficientFuel' };
  }

  let current = state;
  const events: SimEvent[] = [];
  for (let i = 0; i < stepCount; i += 1) {
    const result = stepSim(current, inputAt(i), difficulty);
    current = result.state;
    events.push(...result.events);
    if (
      result.events.some(
        (event) =>
          event.type === 'breakdown' || event.type === 'outOfFuel' || event.type === 'exhausted',
      )
    ) {
      return {
        ok: true,
        state: current,
        arrivedM: Math.min(toM, fromM + (i + 1) * stepM),
        events,
        interrupted: true,
      };
    }
  }
  return { ok: true, state: current, arrivedM: toM, events, interrupted: false };
}

function stationaryInput(minutes: number, activity: 'resting' | 'sleeping'): SimInput {
  return {
    realDtS: (minutes * 60) / TIME_SCALE,
    distanceM: 0,
    speedKmh: 0,
    grade: 0,
    brake: 0,
    roadRoughness: 0,
    raining: false,
    hasRaincoat: false,
    loadKg: 0,
    activity,
  };
}

function elevationAt(points: readonly { distM: number; elevM: number }[], distM: number): number {
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) throw new RangeError('Missing route points');
  if (distM <= first.distM) return first.elevM;
  if (distM >= last.distM) return last.elevM;
  let low = 0;
  let high = points.length - 1;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    const point = points[mid];
    if (point === undefined) throw new RangeError('Missing route point');
    if (point.distM <= distM) low = mid;
    else high = mid;
  }
  const a = points[low];
  const b = points[high];
  if (a === undefined || b === undefined) throw new RangeError('Missing route point');
  return a.elevM + ((distM - a.distM) / (b.distM - a.distM)) * (b.elevM - a.elevM);
}
