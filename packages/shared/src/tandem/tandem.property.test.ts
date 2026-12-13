import fc from 'fast-check';
import { expect, it } from 'vitest';
import * as shared from '../index.ts';
import type { DifficultyParams, SimEvent, SimInput, SimState } from '../index.ts';

interface TandemApi {
  stepPassenger(
    state: SimState,
    input: SimInput,
    difficulty: DifficultyParams,
  ): { state: SimState; events: SimEvent[] };
  splitRental(rentalVnd: number): { firstDriverVnd: number; passengerVnd: number };
  tandemLoadKg(driverPackKg: number, passengerPackKg: number): number;
}
function isFunction<T extends (...args: never[]) => unknown>(value: unknown): value is T {
  return typeof value === 'function';
}
function api<K extends keyof TandemApi>(name: K): TandemApi[K] {
  const exports: Record<string, unknown> = shared;
  const value = exports[name];
  if (!isFunction<TandemApi[K]>(value))
    throw new Error(`T31 chưa có code: export ${name} phải là function`);
  return value;
}
const difficulty = shared.parseDifficultyParams({
  id: 'phuot',
  fuelMul: 1,
  staminaMul: 1,
  hungerMul: 1,
  wearMul: 1,
  failureMul: 1,
  fuelCanRunOut: true,
  failuresEnabled: true,
  fastTravel: false,
  startMoneyVnd: 2_000_000,
});
const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });
const meter = finite(0, 100);
const stateArb: fc.Arbitrary<SimState> = fc
  .record({
    injury: fc.constantFrom('none', 'injured', 'severe'),
    clockMin: finite(0, 10000),
    startWeekday: fc.integer({ min: 0, max: 6 }),
    fuelL: finite(0, shared.SIM_CONSTANTS.tankL),
    stamina: meter,
    satiety: meter,
    hydration: meter,
    bike: fc.record({ tyre: meter, brake: meter, chain: meter, oil: meter }),
    faults: fc.subarray(['flatTyre', 'brakeFade', 'brokenChain', 'overheat'] as const),
    moneyVnd: fc.integer({ min: 0, max: 10_000_000 }),
    rngSeed: fc.integer({ min: 0, max: 0xffffffff }),
    odometerM: finite(0, 1_000_000),
  })
  .map((state) => ({
    ...state,
    stamina: Math.min(state.stamina, shared.INJURY_MAX_STAMINA[state.injury]),
  }));
const inputArb: fc.Arbitrary<SimInput> = fc.record({
  realDtS: finite(0, 2400),
  distanceM: finite(0, 100_000),
  speedKmh: finite(0, 120),
  grade: finite(-0.3, 0.3),
  brake: finite(0, 1),
  roadRoughness: finite(0, 1),
  raining: fc.boolean(),
  hasRaincoat: fc.boolean(),
  activity: fc.constant('riding'),
  loadKg: finite(0, 100),
  coldStaminaMul: finite(1, 2),
});

it('T31 random riding keeps passenger stamina above driver and below injury cap, preserving the vehicle', () => {
  const step = api('stepPassenger');
  fc.assert(
    fc.property(stateArb, inputArb, (state, input) => {
      const before = { ...state, bike: { ...state.bike }, faults: [...state.faults] };
      const driver = shared.stepSim(state, input, difficulty);
      const passenger = step(state, input, difficulty);
      expect(passenger.state.stamina).toBeGreaterThanOrEqual(driver.state.stamina);
      expect(passenger.state.stamina).toBeGreaterThanOrEqual(0);
      expect(passenger.state.stamina).toBeLessThanOrEqual(
        shared.INJURY_MAX_STAMINA[state.injury ?? 'none'],
      );
      expect(passenger.state.fuelL).toBe(before.fuelL);
      expect(passenger.state.bike).toEqual(before.bike);
      expect(passenger.state.faults).toEqual(before.faults);
      expect(passenger.state.rngSeed).toBe(before.rngSeed);
      expect(passenger.state.satiety).toBe(driver.state.satiety);
      expect(passenger.state.hydration).toBe(driver.state.hydration);
      expect(passenger.state.clockMin).toBe(driver.state.clockMin);
      expect(passenger.state.odometerM).toBe(state.odometerM + input.distanceM);
      expect(passenger.events.every((event) => event.type === 'exhausted')).toBe(true);
      expect(state).toEqual(before);
    }),
    { seed: 3101, numRuns: 250 },
  );
});

it('T31 rental split preserves the integer total with the first driver paying the odd đồng', () => {
  const split = api('splitRental');
  fc.assert(
    fc.property(fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }), (rental) => {
      const { firstDriverVnd, passengerVnd } = split(rental);
      expect(Number.isInteger(firstDriverVnd)).toBe(true);
      expect(Number.isInteger(passengerVnd)).toBe(true);
      expect(firstDriverVnd).toBeGreaterThanOrEqual(0);
      expect(passengerVnd).toBeGreaterThanOrEqual(0);
      expect(firstDriverVnd + passengerVnd).toBe(rental);
      expect(firstDriverVnd).toBeGreaterThanOrEqual(passengerVnd);
      expect(firstDriverVnd - passengerVnd).toBeLessThanOrEqual(1);
    }),
    { seed: 3102, numRuns: 250 },
  );
});

it('T31 tandem load includes both packs plus 60 kg and strictly increases fuel for a positive distance', () => {
  const load = api('tandemLoadKg');
  // Whole grams avoid meaningless comparisons dominated by subnormal float rounding.
  const pack = fc.integer({ min: 0, max: 100_000 }).map((grams) => grams / 1000);
  fc.assert(
    fc.property(
      pack,
      pack,
      inputArb,
      fc.integer({ min: 1, max: 100_000 }),
      (a, b, input, distanceM) => {
        const loadKg = load(a, b);
        expect(loadKg).toBeCloseTo(a + 60 + b);
        expect(loadKg).toBeGreaterThanOrEqual(60 + a);
        expect(loadKg).toBeGreaterThanOrEqual(60 + b);
        const solo = shared.fuelUsedL({ ...input, distanceM, loadKg: a }, difficulty);
        const tandem = shared.fuelUsedL({ ...input, distanceM, loadKg }, difficulty);
        expect(tandem).toBeGreaterThan(solo);
      },
    ),
    { seed: 3103, numRuns: 250 },
  );
});
