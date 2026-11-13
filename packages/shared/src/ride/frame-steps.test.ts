import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { MAX_STEP_S } from './motorbike.ts';
import { frameSteps, MAX_FRAME_CATCHUP_S } from './frame-steps.ts';

describe('frameSteps acceptance', () => {
  it('sets the frame catch-up limit to one second', () => {
    expect(MAX_FRAME_CATCHUP_S).toBe(1);
  });

  it('handles zero and intervals no larger than one simulation step', () => {
    expect(frameSteps(0)).toEqual([]);
    expect(frameSteps(0.016)).toEqual([0.016]);
    expect(frameSteps(MAX_STEP_S)).toEqual([MAX_STEP_S]);
  });

  it('splits 0.35 seconds into four equal steps', () => {
    const steps: number[] = frameSteps(0.35);
    expect(steps).toHaveLength(4);
    for (const step of steps) expect(step).toBeCloseTo(0.0875, 12);
    expect(steps.reduce((sum, step) => sum + step, 0)).toBeCloseTo(0.35, 12);
    expect(Math.abs(steps.reduce((sum, step) => sum + step, 0) - 0.35)).toBeLessThanOrEqual(1e-12);
  });

  it('caps a long frame at one second', () => {
    const steps: number[] = frameSteps(5);
    expect(steps).toHaveLength(10);
    for (const step of steps) expect(step).toBe(0.1);
    expect(steps.reduce((sum, step) => sum + step, 0)).toBeCloseTo(1, 12);
  });

  it('uses the configured step and frame limits', () => {
    expect(frameSteps(0.25, 0.05, 0.2)).toEqual([0.05, 0.05, 0.05, 0.05]);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects invalid frame duration %s',
    (dtS) => {
      expect(() => frameSteps(dtS)).toThrow(RangeError);
    },
  );

  it.each([0, -0.1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects invalid maximum step %s',
    (maxStepS) => {
      expect(() => frameSteps(0.1, maxStepS)).toThrow(RangeError);
    },
  );

  it.each([
    [0.1, 0.2],
    [0.1, Number.NaN],
    [0.1, Number.POSITIVE_INFINITY],
    [0.1, Number.NEGATIVE_INFINITY],
  ])('rejects invalid frame limit %s', (maxStepS, maxFrameS) => {
    expect(() => frameSteps(0.1, maxStepS, maxFrameS)).toThrow(RangeError);
  });

  it('preserves equal bounded steps and the capped duration across valid inputs', () => {
    const maxStepArbitrary = fc.double({ min: 0.001, max: 0.5, noNaN: true });
    const inputs = maxStepArbitrary.chain((maxStepS) =>
      fc
        .double({ min: maxStepS, max: 5, noNaN: true })
        .chain((maxFrameS) =>
          fc.double({ min: 0, max: 10, noNaN: true }).map((dtS) => ({ dtS, maxStepS, maxFrameS })),
        ),
    );

    fc.assert(
      fc.property(inputs, ({ dtS, maxStepS, maxFrameS }) => {
        const steps: number[] = frameSteps(dtS, maxStepS, maxFrameS);
        const total = Math.min(dtS, maxFrameS);
        expect(steps).toHaveLength(Math.ceil(total / maxStepS - 1e-9));
        for (const step of steps) {
          expect(step).toBeGreaterThan(0);
          expect(step).toBeLessThanOrEqual(maxStepS + 1e-12);
          expect(Math.abs(step - (steps[0] ?? 0))).toBeLessThanOrEqual(1e-12);
        }
        expect(Math.abs(steps.reduce((sum, step) => sum + step, 0) - total)).toBeLessThanOrEqual(
          1e-9,
        );
      }),
      { numRuns: 250, seed: 20261113 },
    );
  });
});
