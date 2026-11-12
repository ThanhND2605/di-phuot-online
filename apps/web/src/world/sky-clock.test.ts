import { describe, expect, it } from 'vitest';
import { SKY_SNAP_MIN, SKY_TIMELAPSE_TAU_S, stepSkyClock } from './sky-clock';

describe('sky display clock acceptance', () => {
  it('exports a one minute snap threshold and a 0.75 second time constant', () => {
    expect(SKY_SNAP_MIN).toBe(1);
    expect(SKY_TIMELAPSE_TAU_S).toBe(0.75);
  });

  it.each([
    { label: 'first frame', shown: undefined, actual: 1800 },
    { label: 'backward session clock', shown: 1800, actual: 360 },
    { label: 'unchanged clock', shown: 1320, actual: 1320 },
    { label: 'half minute gap', shown: 1320, actual: 1320.5 },
    { label: 'exact one minute gap', shown: 1320, actual: 1321 },
  ])('immediately follows actual on $label', ({ shown, actual }) => {
    expect(stepSkyClock(shown, actual, 1 / 60)).toBe(actual);
  });

  it('covers one exponential time constant of a six hundred minute jump', () => {
    const shown = 1320;
    // One time constant closes 1 - exp(-1) of the gap, independent of its size.
    expect(stepSkyClock(shown, shown + 600, 0.75)).toBeCloseTo(shown + 600 * (1 - Math.exp(-1)), 9);
  });

  it('holds a large gap still when no frame time elapses', () => {
    expect(stepSkyClock(1320, 1920, 0)).toBe(1320);
  });

  it('snaps when the exponential step leaves at most one minute remaining', () => {
    // This starts outside the snap band but enters it during the step.
    expect(stepSkyClock(1320, 1322, 0.75)).toBe(1322);
  });

  it.each([
    { label: 'overnight 22:00 to 06:00', gap: 480, deadlineS: 5.5 },
    { label: 'full day', gap: 1440, deadlineS: 6 },
  ])('visibly fast forwards a $label jump at sixty fps', ({ gap, deadlineS }) => {
    const initial = 1320;
    // Simulation minutes accumulate across midnight: 06:00 next day is 1800.
    const actual = initial + gap;
    let shown = initial;
    let arrivedAtS: number | undefined;
    let progressAtOneSecond: number | undefined;
    for (let frame = 1; frame <= Math.round(deadlineS * 60); frame++) {
      const next = stepSkyClock(shown, actual, 1 / 60);
      expect(next).toBeGreaterThanOrEqual(shown);
      expect(next).toBeLessThanOrEqual(actual);
      shown = next;
      if (frame === 60) progressAtOneSecond = (shown - initial) / gap;
      if (shown === actual) {
        arrivedAtS = frame / 60;
        break;
      }
    }
    if (progressAtOneSecond === undefined)
      throw new Error('Clock arrived before visible timelapse');
    if (arrivedAtS === undefined) throw new Error('Clock did not arrive by the deadline');
    expect(progressAtOneSecond).toBeGreaterThan(0.5);
    expect(progressAtOneSecond).toBeLessThan(0.9);
    expect(arrivedAtS).toBeLessThanOrEqual(deadlineS);
    expect(shown).toBe(actual);
  });

  it.each([
    { label: 'negative dtS', shown: 1320, actual: 1800, dtS: -1, message: 'dtS' },
    { label: 'NaN dtS on first frame', shown: undefined, actual: 1800, dtS: NaN, message: 'dtS' },
    { label: 'infinite dtS on rewind', shown: 1800, actual: 360, dtS: Infinity, message: 'dtS' },
    {
      label: 'NaN actual on first frame',
      shown: undefined,
      actual: NaN,
      dtS: 0,
      message: 'actual',
    },
    { label: 'positive infinite actual', shown: 1320, actual: Infinity, dtS: 0, message: 'actual' },
    {
      label: 'negative infinite actual',
      shown: 1320,
      actual: -Infinity,
      dtS: 0,
      message: 'actual',
    },
  ])('rejects $label with a named RangeError', ({ shown, actual, dtS, message }) => {
    const step = () => stepSkyClock(shown, actual, dtS);
    expect(step).toThrow(RangeError);
    expect(step).toThrow(message);
  });
});
