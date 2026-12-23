import { clamp, STEER_SHOULDER_M, type SoundScene, type TandemRole } from '@phuot/shared';

export interface RideSoundState {
  role: TandemRole | 'solo' | 'walker';
  crashed: boolean;
  rescuing: boolean;
  fuelL: number;
  speedMps: number;
  maxSpeedMps: number;
  throttle: number;
  brake: number;
  travelGrade: number;
  surface: SoundScene['surface'];
  lateralM: number;
  roadHalfWidthM: number;
  raining: boolean;
  clockMin: number;
}

export function buildSoundScene(ride: RideSoundState): SoundScene {
  const passenger = ride.role === 'passenger';
  const lateral = Math.abs(ride.lateralM);
  return {
    engineOn: ride.role !== 'walker' && !ride.crashed && !ride.rescuing && ride.fuelL > 0,
    speedMps: Math.max(0, ride.speedMps),
    // Exhausted walkers have a zero limit; the mix requires a positive denominator.
    maxSpeedMps: ride.maxSpeedMps > 0 ? ride.maxSpeedMps : 1,
    throttle: passenger ? 0 : clamp(ride.throttle, 0, 1),
    brake: passenger ? 0 : clamp(ride.brake, 0, 1),
    grade: ride.travelGrade,
    // Passenger motion bypasses stepSteerRide, so its surface must follow the remote pose.
    surface: passenger
      ? lateral <= ride.roadHalfWidthM
        ? 'road'
        : lateral <= ride.roadHalfWidthM + STEER_SHOULDER_M
          ? 'shoulder'
          : 'offroad'
      : ride.surface,
    raining: ride.raining,
    clockMin: ride.clockMin,
    riverDistM: null,
    zones: { forest: 0, village: 0, pass: 0 },
  };
}
