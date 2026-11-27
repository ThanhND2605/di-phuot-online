import type { CrashTier } from '@phuot/shared';
import { CRASH_RECOVERY_MS } from './sim-session';

export interface CrashPose {
  bikeRollRad: number;
  bikeSlideM: number;
  riderOffset: { right: number; up: number; forward: number };
  riderSpinRad: number;
  shakeM: number;
  fade: number;
  done: boolean;
}

const strength = { light: 0.3, scrape: 0.65, heavy: 1 };
const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/** Pure with two arguments; an optional caller-owned buffer avoids render-loop allocations. */
export function crashPose(tier: CrashTier, tS: number, out?: CrashPose): CrashPose {
  if (!Number.isFinite(tS) || tS < 0)
    throw new RangeError('Crash time must be finite and nonnegative');
  const pose = out ?? {
    bikeRollRad: 0,
    bikeSlideM: 0,
    riderOffset: { right: 0, up: 0, forward: 0 },
    riderSpinRad: 0,
    shakeM: 0,
    fade: 0,
    done: false,
  };
  const duration = CRASH_RECOVERY_MS[tier] / 1000;
  const amount = strength[tier];
  // Shared onset and a fixed recovery window preserve severity ordering at equal wall times.
  const recover = smooth((duration - tS) / 1.1);
  const fall = smooth(tS / 0.65) * recover;
  const tumble = smooth(tS / 2.6) * recover;
  pose.bikeRollRad = -1.38 * fall;
  pose.bikeSlideM = 0.65 * amount * fall;
  pose.riderOffset.right = 2.6 * amount * fall;
  pose.riderOffset.up = 1.2 * amount * smooth(tS / 0.4) * (1 - smooth((tS - 1.4) / 0.7)) * recover;
  pose.riderOffset.forward = 0.4 * amount * fall;
  pose.riderSpinRad = Math.PI * 2 * amount * tumble;
  pose.shakeM = 0.14 * amount * smooth(tS / 0.12) * (1 - smooth(tS / 2.4)) * recover;
  pose.fade = 0.58 * amount * amount * smooth(tS / 1.2) * recover;
  pose.done = tS >= duration;
  return pose;
}
