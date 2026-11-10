import { clamp } from '../math/clamp.ts';

export const SPEED_SCALE = 3;
export const MAX_STEP_S = 0.1;

const GRAVITY_MPS2 = 9.81;
// A gradual lane change should need much less lean than a tight road bend.
const STEER_RESPONSE_LENGTH_M = 5;

export interface RideState {
  distM: number;
  lateralM: number;
  speedMps: number;
  leanRad: number;
}

export interface RideInput {
  throttle: number;
  brake: number;
  steer: number;
}

export interface MotorbikeParams {
  maxSpeedMps: number;
  accelMps2: number;
  brakeDecelMps2: number;
  dragDecelMps2: number;
  gradeSpeedFactor: number;
  steerRateMps: number;
  maxLeanRad: number;
  leanRatePerS: number;
}

export interface RideContext {
  dtS: number;
  grade: number;
  curvaturePerM: number;
  routeLengthM: number;
  roadHalfWidthM: number;
  params: MotorbikeParams;
}

function requireRange(value: number, min: number, max: number, name: string): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`invalid ${name}`);
  }
}

export function stepRide(state: RideState, input: RideInput, ctx: RideContext): RideState {
  for (const field of ['distM', 'lateralM', 'speedMps', 'leanRad'] as const) {
    requireRange(state[field], -Infinity, Infinity, `state.${field}`);
  }
  requireRange(input.throttle, 0, 1, 'throttle');
  requireRange(input.brake, 0, 1, 'brake');
  requireRange(input.steer, -1, 1, 'steer');
  requireRange(ctx.dtS, 0, Infinity, 'dtS');
  requireRange(ctx.grade, -Infinity, Infinity, 'grade');
  requireRange(ctx.curvaturePerM, -Infinity, Infinity, 'curvaturePerM');
  requireRange(ctx.routeLengthM, 0, Infinity, 'routeLengthM');
  requireRange(ctx.roadHalfWidthM, 0, Infinity, 'roadHalfWidthM');
  const { params } = ctx;
  for (const field of [
    'maxSpeedMps',
    'accelMps2',
    'brakeDecelMps2',
    'dragDecelMps2',
    'gradeSpeedFactor',
    'steerRateMps',
    'maxLeanRad',
    'leanRatePerS',
  ] as const) {
    requireRange(params[field], 0, Infinity, `params.${field}`);
  }
  if (params.maxSpeedMps === 0) throw new RangeError('maxSpeedMps must be positive');

  const dtS = Math.min(ctx.dtS, MAX_STEP_S);
  const speed = clamp(state.speedMps, 0, params.maxSpeedMps);
  const uphillCap =
    params.maxSpeedMps * Math.max(0.2, 1 - params.gradeSpeedFactor * Math.max(0, ctx.grade));
  // Grade is rise/run, so its angle is atan(grade), including on steep slopes.
  const gravityAccel = GRAVITY_MPS2 * (ctx.grade / Math.hypot(1, ctx.grade));
  // The uphill cap already models limited power; charging full gravity again would stall climbs.
  const acceleration =
    input.throttle * (params.accelMps2 + Math.max(0, gravityAccel)) -
    input.brake * params.brakeDecelMps2 -
    (1 - input.throttle) * params.dragDecelMps2 -
    gravityAccel;
  let speedMps: number;
  if (speed > uphillCap) {
    // Excess speed bleeds off without engine thrust; a sustainable cap prevents undershoot.
    const passiveDecel =
      params.dragDecelMps2 + gravityAccel + input.brake * params.brakeDecelMps2;
    speedMps = clamp(
      speed - passiveDecel * dtS,
      acceleration >= 0 ? uphillCap : 0,
      params.maxSpeedMps,
    );
  } else {
    speedMps = clamp(speed + acceleration * dtS, 0, uphillCap);
  }
  // Semi-implicit Euler lets throttle move a stopped bike on its first step.
  const distM = clamp(
    clamp(state.distM, 0, ctx.routeLengthM) + speedMps * SPEED_SCALE * dtS,
    0,
    ctx.routeLengthM,
  );
  if (distM === ctx.routeLengthM) speedMps = 0;

  const lateralM = clamp(
    clamp(state.lateralM, -ctx.roadHalfWidthM, ctx.roadHalfWidthM) +
      input.steer * params.steerRateMps * (speedMps / params.maxSpeedMps) * dtS,
    -ctx.roadHalfWidthM,
    ctx.roadHalfWidthM,
  );
  const steerCurvature =
    (input.steer * (params.steerRateMps / params.maxSpeedMps)) / STEER_RESPONSE_LENGTH_M;
  const targetLean = clamp(
    Math.atan((speedMps ** 2 * (ctx.curvaturePerM + steerCurvature)) / GRAVITY_MPS2),
    -params.maxLeanRad,
    params.maxLeanRad,
  );
  const lean = clamp(state.leanRad, -params.maxLeanRad, params.maxLeanRad);
  const leanStep = params.leanRatePerS * dtS;
  const leanRad = lean + clamp(targetLean - lean, -leanStep, leanStep);

  return { distM, lateralM, speedMps, leanRad };
}
