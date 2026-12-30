export const CHASE_FRAME = { wheelMinNdc: -0.72, helmetMaxNdc: 0.25 } as const;
// The complete model may extend beyond the tighter road-contact/helmet guide band.
const MODEL_FRAME = { minNdc: -0.8, maxNdc: 0.45 } as const;

export interface ChaseFraming {
  /** Positive pitches the view upward. */
  pitchRad: number;
  /** Camera height above the wheel contact point, including the rider model's lift. */
  aboveWheelM: number;
  /** Horizontal camera-to-rider distance. */
  flatDistanceM: number;
  /** Helmet height above the wheel contact point. */
  riderHeightM: number;
  /** Vertical field of view. */
  fovRad: number;
  /** 1 applies the full correction; 0 preserves pitchRad. */
  weight: number;
  /** Elevation extrema of the pitched model, using each point's own view depth. */
  modelMinElevationRad?: number;
  modelMaxElevationRad?: number;
}

export function framedPitchRad(input: ChaseFraming): number {
  const { pitchRad, aboveWheelM, flatDistanceM, riderHeightM, fovRad, weight } = input;
  if (weight === 0) return pitchRad;
  const halfFovTan = Math.tan(fovRad / 2);
  let lower =
    Math.atan2(riderHeightM - aboveWheelM, flatDistanceM) -
    Math.atan(CHASE_FRAME.helmetMaxNdc * halfFovTan);
  let upper =
    Math.atan2(-aboveWheelM, flatDistanceM) - Math.atan(CHASE_FRAME.wheelMinNdc * halfFovTan);
  if (input.modelMinElevationRad !== undefined)
    upper = Math.min(
      upper,
      input.modelMinElevationRad - Math.atan(MODEL_FRAME.minNdc * halfFovTan),
    );
  if (input.modelMaxElevationRad !== undefined)
    lower = Math.max(
      lower,
      input.modelMaxElevationRad - Math.atan(MODEL_FRAME.maxNdc * halfFovTan),
    );
  const clamped = lower > upper ? (lower + upper) / 2 : Math.max(lower, Math.min(upper, pitchRad));
  if (clamped === pitchRad) return pitchRad;
  if (weight === 1) return clamped;
  return pitchRad + (clamped - pitchRad) * weight;
}
