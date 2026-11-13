import { MAX_STEP_S } from './motorbike.ts';

export const MAX_FRAME_CATCHUP_S = 1;

export function frameSteps(
  dtS: number,
  maxStepS = MAX_STEP_S,
  maxFrameS = MAX_FRAME_CATCHUP_S,
): number[] {
  if (
    !Number.isFinite(dtS) ||
    dtS < 0 ||
    !Number.isFinite(maxStepS) ||
    maxStepS <= 0 ||
    !Number.isFinite(maxFrameS) ||
    maxFrameS < maxStepS
  ) {
    throw new RangeError('Expected a nonnegative duration and finite positive step/frame limits');
  }
  const total = Math.min(dtS, maxFrameS);
  const count = Math.ceil(total / maxStepS - 1e-9);
  return count > 0 ? Array<number>(count).fill(total / count) : [];
}
