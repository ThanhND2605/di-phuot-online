import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyBody } from './body.ts';
import { createInitialState, stepSim } from './step.ts';
import type { Activity, DifficultyParams, SimInput } from './types.ts';
import { validateInput } from './validate.ts';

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
const initial = {
  ...createInitialState(difficulty, 42, 0),
  clockMin: 600,
  stamina: 80,
  satiety: 80,
  hydration: 80,
};
function input(activity: Activity): SimInput {
  return {
    realDtS: 1200,
    distanceM: activity === 'riding' ? 1000 : 0,
    speedKmh: activity === 'riding' ? 40 : 0,
    grade: 0,
    brake: 0,
    roadRoughness: 0,
    raining: false,
    hasRaincoat: false,
    activity,
    loadKg: 0,
  };
}
const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });
const activities = ['riding', 'idle', 'resting', 'sleeping'] as const;

// tại sao: stepSim gọi applyBody; cùng hợp đồng phải đúng ở cả API cơ thể lẫn bước tổng.
for (const run of [applyBody, stepSim]) {
  describe(`T21-S2a cold stamina through ${run.name}`, () => {
    it.each([
      { activity: 'riding', coldStaminaMul: 1.2 },
      { activity: 'idle', coldStaminaMul: 1.15 },
    ] satisfies { activity: Activity; coldStaminaMul: number }[])(
      'multiplies only the stamina loss for $activity by $coldStaminaMul',
      ({ activity, coldStaminaMul }) => {
        // tại sao: ban ngày, đủ no/nước và thể lực 80 tránh clamp làm mất tỷ lệ hao.
        const base = input(activity);
        const normal = run(initial, base, difficulty).state;
        const cold = run(initial, { ...base, coldStaminaMul }, difficulty).state;
        const loss = initial.stamina - normal.stamina;
        expect(loss).toBeGreaterThan(0);
        expect(initial.stamina - cold.stamina).toBeCloseTo(loss * coldStaminaMul, 10);
        expect(cold.satiety).toBe(normal.satiety);
        expect(cold.hydration).toBe(normal.hydration);
      },
    );

    it.each(['resting', 'sleeping'] as const)('keeps recovery unchanged for %s', (activity) => {
      const base = input(activity);
      const normal = run(initial, base, difficulty);
      expect(normal.state.stamina).toBeGreaterThan(initial.stamina);
      expect(run(initial, { ...base, coldStaminaMul: 1.2 }, difficulty)).toEqual(normal);
    });

    it.each(activities)('coldStaminaMul 1 equals omission for %s', (activity) => {
      const base = input(activity);
      expect(run(initial, { ...base, coldStaminaMul: 1 }, difficulty)).toEqual(
        run(initial, base, difficulty),
      );
    });

    it('never increases stamina and preserves nutrition for valid random inputs (property)', () => {
      fc.assert(
        fc.property(
          fc.record({
            stamina: finite(0, 100),
            satiety: finite(0, 100),
            hydration: finite(0, 100),
            clockMin: finite(0, 100_000),
            injury: fc.constantFrom('none', 'injured', 'severe'),
          }),
          fc.record({
            activity: fc.constantFrom(...activities),
            realDtS: finite(0, 10_000),
            speedKmh: finite(0, 100),
            grade: finite(-1, 1),
            brake: finite(0, 1),
            roadRoughness: finite(0, 1),
            raining: fc.boolean(),
            hasRaincoat: fc.boolean(),
            loadKg: finite(0, 200),
          }),
          finite(0, 10_000),
          finite(1, 2),
          (statePatch, inputPatch, distanceM, coldStaminaMul) => {
            const state = { ...initial, ...statePatch };
            const base = {
              ...input(inputPatch.activity),
              ...inputPatch,
              distanceM: inputPatch.activity === 'riding' ? distanceM : 0,
            };
            const normal = run(state, base, difficulty).state;
            const cold = run(state, { ...base, coldStaminaMul }, difficulty).state;
            expect(cold.stamina).toBeLessThanOrEqual(normal.stamina);
            expect(cold.satiety).toBe(normal.satiety);
            expect(cold.hydration).toBe(normal.hydration);
          },
        ),
        { seed: 20261111, numRuns: 1000 },
      );
    });

    it.each([0.9, 2.1, NaN, Infinity, -Infinity])(
      'rejects coldStaminaMul %s with RangeError',
      (coldStaminaMul) => {
        expect(() => run(initial, { ...input('riding'), coldStaminaMul }, difficulty)).toThrow(
          RangeError,
        );
      },
    );
  });
}

describe('T21-S2a cold stamina input validation', () => {
  it.each([0.9, 2.1, NaN, Infinity, -Infinity])('rejects coldStaminaMul %s', (coldStaminaMul) => {
    expect(() => validateInput({ ...input('riding'), coldStaminaMul })).toThrow(RangeError);
  });

  it.each([1, 1.2, 2])('accepts coldStaminaMul %s', (coldStaminaMul) => {
    expect(() => validateInput({ ...input('riding'), coldStaminaMul })).not.toThrow();
  });
});
