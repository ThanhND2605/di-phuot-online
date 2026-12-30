export const CHASE_FRAME = { wheelMinNdc: -0.72, helmetMaxNdc: 0.25 } as const;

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
}

export function framedPitchRad(input: ChaseFraming): number;
export function framedPitchRad(): number {
  throw new Error('not implemented');
}
