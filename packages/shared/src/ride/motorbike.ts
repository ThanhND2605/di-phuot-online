export const SPEED_SCALE = 3;
export const MAX_STEP_S = 0.1;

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

export function stepRide(state: RideState, input: RideInput, ctx: RideContext): RideState;
export function stepRide(): RideState {
  throw new Error('not implemented');
}
