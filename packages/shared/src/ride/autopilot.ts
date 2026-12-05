import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import type { MotorbikeParams, RideInput } from './motorbike.ts';
import type { SteerRideState } from './steer-ride.ts';

export const AUTOPILOT_CRUISE_MPS = 45 / 3.6;
export const AUTOPILOT_LOOKAHEAD_M = 200;
export const AUTOPILOT_SAMPLE_M = 5;
export const AUTOPILOT_DECEL_MPS2 = 2.5;
export const AUTOPILOT_TURN_MARGIN = 0.7;
export const AUTOPILOT_DOWNHILL_GAIN = 3;
export const AUTOPILOT_DOWNHILL_MIN = 0.6;
export const AUTOPILOT_STOP_WINDOW_M = 40;
export const AUTOPILOT_ARRIVE_SPEED_MPS = 0.5;

export interface AutopilotStop {
  id: string;
  distM: number;
}

export interface AutopilotContext {
  network: RoadNetwork;
  params: MotorbikeParams;
  roadHalfWidthM: number;
  gradeAt(segment: NetworkSegment, distM: number): number;
  curvatureAt(segment: NetworkSegment, distM: number): number;
  stops: readonly AutopilotStop[];
  skipStopIds: ReadonlySet<string>;
  laneOffsetM: number;
}

export interface AutopilotCommand {
  input: RideInput;
  targetSpeedMps: number;
  arrived: { kind: 'stop'; stopId: string } | { kind: 'deadEnd' } | null;
}

export function autopilotTargetSpeed(state: SteerRideState, ctx: AutopilotContext): number;
export function autopilotTargetSpeed(): number {
  throw new Error('not implemented');
}

export function autopilotCommand(state: SteerRideState, ctx: AutopilotContext): AutopilotCommand;
export function autopilotCommand(): AutopilotCommand {
  throw new Error('not implemented');
}
