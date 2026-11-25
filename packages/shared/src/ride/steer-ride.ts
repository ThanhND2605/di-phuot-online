import type { RoadNetwork } from '../network/schema.ts';
import type { MotorbikeParams, RideInput } from './motorbike.ts';
import type { NetRideContext, NetRideState } from './network-ride.ts';

export interface SteerRideState extends NetRideState {
  x: number;
  y: number;
  headingRad: number;
}

export interface SteerRideContext extends NetRideContext {
  assist: number;
}

export const STEER_SHOULDER_M = 1.5;

export function stepSteerRide(
  state: SteerRideState,
  input: RideInput,
  ctx: SteerRideContext,
): { state: SteerRideState; blocked: boolean; crossedJunctionIds: string[] } {
  void state;
  void input;
  void ctx;
  throw new Error('not implemented');
}

export function initSteerRide(network: RoadNetwork, ride: NetRideState): SteerRideState {
  void network;
  void ride;
  throw new Error('not implemented');
}

export function minTurnRadiusM(speedMps: number, params: MotorbikeParams): number {
  void speedMps;
  void params;
  throw new Error('not implemented');
}
