import fc from 'fast-check';
import { expect, it } from 'vitest';
import * as shared from '../index.ts';
import type { DifficultyParams, SimEvent, SimInput, SimState } from '../index.ts';

interface StrandedApi {
  supportFareVnd(distanceM: number): number;
  walkAdvanceM(realDtS: number, stamina: number): number;
  stepWalker(
    state: SimState,
    input: SimInput,
    difficulty: DifficultyParams,
  ): { state: SimState; events: SimEvent[] };
}
function isFunction<T extends (...args: never[]) => unknown>(value: unknown): value is T {
  return typeof value === 'function';
}
function api<K extends keyof StrandedApi>(name: K): StrandedApi[K] {
  const exports: Record<string, unknown> = shared;
  const value = exports[name];
  if (!isFunction<StrandedApi[K]>(value))
    throw new Error(`T31 D2 chưa có code: export ${name} phải là function`);
  return value;
}
const difficulty: DifficultyParams = {
  id: 'phuot',
  fuelMul: 1,
  staminaMul: 1.5,
  hungerMul: 1,
  wearMul: 1,
  failureMul: 1,
  fuelCanRunOut: true,
  failuresEnabled: true,
  fastTravel: false,
  startMoneyVnd: 2_000_000,
};
const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });
const stateArb: fc.Arbitrary<SimState> = fc
  .record({
    injury: fc.constantFrom('none', 'injured', 'severe'),
    stamina: finite(0, 100),
    satiety: finite(0, 100),
    hydration: finite(0, 100),
    clockMin: finite(0, 10000),
    rngSeed: fc.integer({ min: 0, max: 0xffffffff }),
  })
  .map((value) => ({
    ...shared.createInitialState(difficulty, value.rngSeed, 6),
    ...value,
    stamina: Math.min(value.stamina, shared.INJURY_MAX_STAMINA[value.injury]),
  }));
const inputArb: fc.Arbitrary<SimInput> = fc.record({
  realDtS: finite(0, 2400),
  distanceM: finite(0, 100000),
  speedKmh: fc.constant(4.5),
  grade: finite(-0.3, 0.3),
  brake: finite(0, 1),
  roadRoughness: finite(0, 1),
  raining: fc.boolean(),
  hasRaincoat: fc.boolean(),
  activity: fc.constant('riding'),
  loadKg: finite(0, 100),
  coldStaminaMul: finite(1, 2),
});

it('T31 D2 fare has a floor, 1000 VND steps, covers the raw rate and never decreases', () => {
  const fare = api('supportFareVnd');
  fc.assert(
    fc.property(
      // Integer millimetres give reproducible fractional-metre prices without overflow.
      fc.integer({ min: 0, max: 1_000_000_000 }),
      fc.integer({ min: 0, max: 1_000_000_000 }),
      (a, b) => {
        const distanceM = Math.min(a, b) / 1000;
        const fartherM = Math.max(a, b) / 1000;
        const price = fare(distanceM);
        const fartherPrice = fare(fartherM);
        for (const [distance, amount] of [
          [distanceM, price],
          [fartherM, fartherPrice],
        ] as const) {
          expect(amount).toBeGreaterThanOrEqual(30000);
          expect(amount % 1000).toBe(0);
          expect(amount).toBeGreaterThanOrEqual(8 * distance);
        }
        expect(fartherPrice).toBeGreaterThanOrEqual(price);
      },
    ),
    { seed: 3121, numRuns: 250 },
  );
});

it('T31 D2 walking distance is nonnegative and proportional to time for positive stamina', () => {
  const walk = api('walkAdvanceM');
  fc.assert(
    fc.property(finite(0, 3600), finite(0.001, 100), finite(0, 10), (dt, stamina, factor) => {
      const distance = walk(dt, stamina);
      expect(distance).toBeGreaterThanOrEqual(0);
      expect(distance).toBeCloseTo(1.25 * shared.SPEED_SCALE * dt, 8);
      expect(walk(dt * factor, stamina)).toBeCloseTo(distance * factor, 8);
      expect(walk(dt, 0)).toBe(0);
    }),
    { seed: 3122, numRuns: 250 },
  );
});

it('T31 D2 riding walkers lose at least rider stamina and stay within their injury cap', () => {
  const walk = api('stepWalker');
  fc.assert(
    fc.property(stateArb, inputArb, (state, input) => {
      const before = { ...state, bike: { ...state.bike }, faults: [...state.faults] };
      const rider = shared.stepSim(state, input, difficulty);
      const result = walk(state, input, difficulty);
      expect(result.state.stamina).toBeLessThanOrEqual(rider.state.stamina);
      expect(result.state.stamina).toBeGreaterThanOrEqual(0);
      expect(result.state.stamina).toBeLessThanOrEqual(
        shared.INJURY_MAX_STAMINA[state.injury ?? 'none'],
      );
      expect(result.state.fuelL).toBe(before.fuelL);
      expect(result.state.bike).toEqual(before.bike);
      expect(result.state.faults).toEqual(before.faults);
      expect(result.state.rngSeed).toBe(before.rngSeed);
      expect(result.state.odometerM).toBe(before.odometerM + input.distanceM);
      expect(result.state.satiety).toBe(rider.state.satiety);
      expect(result.state.hydration).toBe(rider.state.hydration);
      expect(result.state.clockMin).toBe(rider.state.clockMin);
      expect(result.events.every((event) => event.type === 'exhausted')).toBe(true);
      expect(state).toEqual(before);
    }),
    { seed: 3123, numRuns: 250 },
  );
});
