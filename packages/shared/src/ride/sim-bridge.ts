import type { MotorbikeParams } from './motorbike.ts';
import type { RideLimits, SimInput } from '../sim/types.ts';

export function applyRideLimits(params: MotorbikeParams, limits: RideLimits): MotorbikeParams {
  void params;
  void limits;
  throw new Error('not implemented');
}

export function shakeSteer(steer: number, shake: number, timeS: number): number {
  void steer;
  void shake;
  void timeS;
  throw new Error('not implemented');
}

export function simInputFromRide(args: {
  prevDistM: number;
  nextDistM: number;
  realDtS: number;
  speedMps: number;
  grade: number;
  brake: number;
  roadRoughness: number;
  raining: boolean;
  hasRaincoat: boolean;
  loadKg: number;
}): SimInput {
  void args;
  throw new Error('not implemented');
}
