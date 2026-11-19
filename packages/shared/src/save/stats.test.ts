import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createInitialState } from '../sim/step.ts';
import { SIM_CONSTANTS } from '../sim/types.ts';
import type { DifficultyParams, FaultId } from '../sim/types.ts';
import {
  FINISH_TOLERANCE_M,
  initTripStats,
  countNewFaults,
  recordStep,
  markFinished,
  isAtFinish,
  tripSummary,
} from './stats';

const faultIds: FaultId[] = ['flatTyre', 'brakeFade', 'brokenChain', 'overheat'];
const difficulty: DifficultyParams = {
  id: 'phuot',
  fuelMul: 1,
  staminaMul: 1,
  hungerMul: 1,
  wearMul: 1,
  failureMul: 1,
  fuelCanRunOut: true,
  failuresEnabled: true,
  fastTravel: true,
  startMoneyVnd: 2_000_000,
};
function summarySim() {
  return {
    ...createInitialState(difficulty, 42, 1),
    clockMin: 3620,
    odometerM: 168_349,
    moneyVnd: 250_000,
  };
}
function summaryStats() {
  return {
    startClockMin: SIM_CONSTANTS.startClockMin,
    breakdowns: 3,
    playS: 3629,
    finished: false,
  };
}
const expectedSummary = {
  distanceKm: 168.3,
  gameMinutes: 3200,
  days: 2,
  hours: 5,
  minutes: 20,
  playMinutes: 60,
  breakdowns: 3,
  moneyVnd: 250_000,
};

describe('trip stats (save-design §1.2)', () => {
  it('initializes stats at minute 420', () => {
    expect(initTripStats(420)).toEqual({
      startClockMin: 420,
      breakdowns: 0,
      playS: 0,
      finished: false,
    });
  });
  it.each([-1, NaN, Infinity])('rejects startClockMin %s with RangeError', (value) => {
    expect(() => initTripStats(value)).toThrow(RangeError);
  });

  const faultCases: [FaultId[], FaultId[], number][] = [
    [[], [], 0],
    [[], ['flatTyre'], 1],
    [['flatTyre'], ['flatTyre'], 0],
    [['flatTyre'], [], 0],
    [['flatTyre'], ['flatTyre', 'overheat'], 1],
    [[], ['flatTyre', 'flatTyre'], 1],
    [[], faultIds, 4],
  ];
  it.each(faultCases)('counts new distinct faults from %j to %j as %s', (prev, next, count) => {
    expect(countNewFaults(Object.freeze(prev), Object.freeze(next))).toBe(count);
  });

  it('records new faults and elapsed play time in a new object without mutation', () => {
    const stats = Object.freeze(summaryStats());
    const snapshot = { ...stats };
    const step = Object.freeze({
      prevFaults: Object.freeze<FaultId[]>(['flatTyre']),
      nextFaults: Object.freeze<FaultId[]>(['flatTyre', 'overheat']),
      playDtS: 2.5,
    });
    const stepSnapshot = {
      prevFaults: ['flatTyre'],
      nextFaults: ['flatTyre', 'overheat'],
      playDtS: 2.5,
    };
    const after = recordStep(stats, step);
    expect(after).toEqual({ ...snapshot, breakdowns: 4, playS: 3631.5 });
    expect(after).not.toBe(stats);
    expect(stats).toEqual(snapshot);
    expect(step).toEqual(stepSnapshot);
  });
  it('accepts a zero play duration and still counts new faults', () => {
    const stats = initTripStats(420);
    expect(recordStep(stats, { prevFaults: [], nextFaults: ['flatTyre'], playDtS: 0 })).toEqual({
      startClockMin: 420,
      breakdowns: 1,
      playS: 0,
      finished: false,
    });
  });
  it.each([-0.1, NaN, Infinity])('rejects playDtS %s with RangeError', (playDtS) => {
    expect(() =>
      recordStep(initTripStats(420), { prevFaults: [], nextFaults: [], playDtS }),
    ).toThrow(RangeError);
  });
  it('counts a repaired fault that breaks again as a second breakdown', () => {
    let stats = initTripStats(420);
    let prevFaults: FaultId[] = [];
    for (const nextFaults of [['flatTyre'], [], ['flatTyre']] satisfies FaultId[][]) {
      stats = recordStep(stats, { prevFaults, nextFaults, playDtS: 1 });
      prevFaults = nextFaults;
    }
    expect(stats).toEqual({ startClockMin: 420, breakdowns: 2, playS: 3, finished: false });
  });
  it('continues recording steps after finished', () => {
    expect(
      recordStep(
        { ...initTripStats(420), finished: true },
        {
          prevFaults: [],
          nextFaults: ['overheat'],
          playDtS: 2,
        },
      ),
    ).toEqual({ startClockMin: 420, breakdowns: 1, playS: 2, finished: true });
  });
  it('never decreases counters and sums newly appearing faults over arbitrary step sequences', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            nextFaults: fc.array(fc.constantFrom(...faultIds), { maxLength: 8 }),
            playDtS: fc.integer({ min: 0, max: 60_000 }).map((n) => n / 4),
          }),
          { maxLength: 100 },
        ),
        (steps) => {
          let stats = initTripStats(420);
          let prevFaults: FaultId[] = [];
          let totalBreakdowns = 0;
          let totalPlayS = 0;
          for (const step of steps) {
            totalBreakdowns += countNewFaults(prevFaults, step.nextFaults);
            totalPlayS += step.playDtS;
            const after = recordStep(stats, { ...step, prevFaults });
            expect(after.breakdowns).toBeGreaterThanOrEqual(stats.breakdowns);
            expect(after.playS).toBeGreaterThanOrEqual(stats.playS);
            expect(after.breakdowns).toBe(totalBreakdowns);
            expect(after.playS).toBe(totalPlayS);
            stats = after;
            prevFaults = step.nextFaults;
          }
          expect(stats.breakdowns).toBe(totalBreakdowns);
          expect(stats.playS).toBe(totalPlayS);
        },
      ),
    );
  });

  it('marks finished without mutation, preserves other fields and is idempotent', () => {
    const stats = Object.freeze(summaryStats());
    const snapshot = { ...stats };
    const finished = markFinished(stats);
    expect(finished).toEqual({ ...snapshot, finished: true });
    expect(finished).not.toBe(stats);
    expect(stats).toEqual(snapshot);
    Object.freeze(finished);
    const again = markFinished(finished);
    expect(again).toEqual(finished);
    expect(again).not.toBe(finished);
  });

  it('exports a finish tolerance of five metres', () => {
    expect(FINISH_TOLERANCE_M).toBe(5);
  });
  it.each([
    [180_000 - 5, true],
    [180_000 - 5.01, false],
    [180_000, true],
    [180_010, true],
    [0, false],
  ])('checks finish at distance %s for a 180000 m route', (distM, expected) => {
    expect(isAtFinish(distM, 180_000)).toBe(expected);
  });
  it.each([
    [0, 0],
    [0, -1],
    [-1, 180_000],
    [NaN, 180_000],
    [Infinity, 180_000],
    [0, NaN],
    [0, Infinity],
  ])('rejects distance %s and route length %s with RangeError', (distM, routeLengthM) => {
    expect(() => isAtFinish(distM, routeLengthM)).toThrow(RangeError);
  });

  it('summarizes distance, game time, play time, breakdowns and money', () => {
    expect(tripSummary(summaryStats(), summarySim())).toEqual(expectedSummary);
  });
  it('floors fractional game minutes', () => {
    expect(tripSummary(summaryStats(), { ...summarySim(), clockMin: 3620.9 })).toEqual(
      expectedSummary,
    );
  });
  it('rounds distance to one decimal kilometre', () => {
    expect(tripSummary(summaryStats(), { ...summarySim(), odometerM: 168_350 })).toEqual({
      ...expectedSummary,
      distanceKm: 168.4,
    });
  });
  it.each([
    [29, 0],
    [30, 1],
  ])('rounds %s play seconds to %s minutes', (playS, playMinutes) => {
    expect(tripSummary({ ...summaryStats(), playS }, summarySim())).toEqual({
      ...expectedSummary,
      playMinutes,
    });
  });
  it('rejects a clock before the start with RangeError', () => {
    expect(() => tripSummary(summaryStats(), { ...summarySim(), clockMin: 419 })).toThrow(
      RangeError,
    );
  });
  it.each(['clockMin', 'odometerM', 'moneyVnd'] as const)('rejects non-finite sim %s', (key) => {
    for (const value of [NaN, Infinity, -Infinity]) {
      expect(() => tripSummary(summaryStats(), { ...summarySim(), [key]: value })).toThrow(
        RangeError,
      );
    }
  });
  it.each(['startClockMin', 'breakdowns', 'playS'] as const)(
    'rejects non-finite stats %s',
    (key) => {
      for (const value of [NaN, Infinity, -Infinity]) {
        expect(() => tripSummary({ ...summaryStats(), [key]: value }, summarySim())).toThrow(
          RangeError,
        );
      }
    },
  );
  it('decomposes every generated nonnegative game duration into days, hours and minutes', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000_000 }), (gameMinutes) => {
        const summary = tripSummary(initTripStats(420), {
          ...summarySim(),
          clockMin: 420 + gameMinutes,
        });
        expect(summary.gameMinutes).toBe(gameMinutes);
        expect(summary.days * 1440 + summary.hours * 60 + summary.minutes).toBe(gameMinutes);
        expect(summary.hours).toBeGreaterThanOrEqual(0);
        expect(summary.hours).toBeLessThan(24);
        expect(summary.minutes).toBeGreaterThanOrEqual(0);
        expect(summary.minutes).toBeLessThan(60);
      }),
    );
  });
});
