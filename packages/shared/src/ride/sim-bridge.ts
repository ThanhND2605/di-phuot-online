import type { MotorbikeParams } from './motorbike.ts';
import type { RideLimits, SimInput } from '../sim/types.ts';
import { clamp } from '../math/clamp.ts';

// Shake stays a small steering disturbance so the rider can still control the bike.
const STEER_SHAKE_AMPLITUDE = 0.35;
// This rate gives a visible, smooth wobble without tying it to frame rate.
const STEER_SHAKE_FREQUENCY_HZ = 1.7;

function requireRange(value: number, min: number, max: number, name: string): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`invalid ${name}`);
  }
}

export function applyRideLimits(params: MotorbikeParams, limits: RideLimits): MotorbikeParams {
  if (Number.isNaN(limits.maxSpeedKmh) || limits.maxSpeedKmh < 0) {
    throw new RangeError('invalid maxSpeedKmh');
  }
  requireRange(limits.brakeMul, 0, 1, 'brakeMul');
  requireRange(limits.steerShake, 0, 1, 'steerShake');
  requireRange(limits.visionBlur, 0, 1, 'visionBlur');

  const speedCapMps = limits.maxSpeedKmh / 3.6;
  return {
    ...params,
    maxSpeedMps: Math.min(params.maxSpeedMps, speedCapMps),
    brakeDecelMps2: params.brakeDecelMps2 * limits.brakeMul,
  };
}

export function shakeSteer(steer: number, shake: number, timeS: number): number {
  requireRange(steer, -1, 1, 'steer');
  requireRange(shake, 0, 1, 'shake');
  if (!Number.isFinite(timeS)) throw new RangeError('invalid timeS');
  if (shake === 0) return steer;
  return clamp(
    steer +
      STEER_SHAKE_AMPLITUDE * shake * Math.sin(2 * Math.PI * STEER_SHAKE_FREQUENCY_HZ * timeS),
    -1,
    1,
  );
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
  requireRange(args.realDtS, 0, Infinity, 'realDtS');
  requireRange(args.speedMps, 0, Infinity, 'speedMps');
  const distanceM = clamp(args.nextDistM - args.prevDistM, 0, Infinity);
  return {
    realDtS: args.realDtS,
    distanceM,
    speedKmh: args.speedMps * 3.6,
    grade: args.grade,
    brake: args.brake,
    roadRoughness: args.roadRoughness,
    raining: args.raining,
    hasRaincoat: args.hasRaincoat,
    // The end of a road or an obstacle can stop the bike in the same step that still moved it.
    activity: args.speedMps > 0 || distanceM > 0 ? 'riding' : 'idle',
    loadKg: args.loadKg,
  };
}
