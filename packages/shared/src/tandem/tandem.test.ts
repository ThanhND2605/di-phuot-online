import { describe, expect, it } from 'vitest';
import * as shared from '../index.ts';
import type {
  BikeCondition,
  CrashTier,
  DifficultyParams,
  FaultId,
  MotorbikeParams,
  SimEvent,
  SimInput,
  SimState,
} from '../index.ts';

type TandemRole = 'driver' | 'passenger';
type StopService = 'fuel' | 'repair' | 'meal' | 'lodging' | 'rest' | 'first-aid';
interface BikeShare {
  fuelL: number;
  bike: BikeCondition;
  faults: FaultId[];
}
interface TandemApi {
  bikeShareOf(state: SimState): BikeShare;
  withBikeShare(state: SimState, share: BikeShare): SimState;
  stepPassenger(
    state: SimState,
    input: SimInput,
    difficulty: DifficultyParams,
  ): { state: SimState; events: SimEvent[] };
  tandemLoadKg(driverPackKg: number, passengerPackKg: number): number;
  tandemMotorbikeParams(p: MotorbikeParams): MotorbikeParams;
  applyPassengerCrash(state: SimState, tier: CrashTier): { state: SimState; recoverMin: number };
  isStopped(speedMps: number): boolean;
  canSwap(input: { speedMps: number; partnerConnected: boolean; busy: boolean }): boolean;
  canDismount(input: { speedMps: number; busy: boolean }): boolean;
  canBoard(input: {
    driverSpeedMps: number;
    distanceM: number;
    driverHasPassenger: boolean;
    walkerRentedBike: boolean;
    walkerOnSupportRide: boolean;
  }): boolean;
  suggestSwap(input: { driverStamina: number; passengerStamina: number }): boolean;
  servicePayer(service: StopService): 'driver' | 'self';
  canUseService(role: TandemRole, service: StopService): boolean;
  splitRental(rentalVnd: number): { firstDriverVnd: number; passengerVnd: number };
}

// The signature is the acceptance contract; only export availability is checked here.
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
function initial(): SimState {
  return {
    ...shared.createInitialState(difficulty, 31, 0),
    odometerM: 123,
    bike: { tyre: 91, brake: 82, chain: 73, oil: 64 },
    faults: ['flatTyre'],
  };
}
const riding: SimInput = {
  realDtS: 1200,
  distanceM: 1000,
  speedKmh: 40,
  grade: 0,
  brake: 0,
  roadRoughness: 0,
  raining: false,
  hasRaincoat: false,
  activity: 'riding',
  loadKg: 5,
};
const params: MotorbikeParams = {
  maxSpeedMps: 20,
  accelMps2: 2,
  brakeDecelMps2: 5,
  dragDecelMps2: 0.3,
  gradeSpeedFactor: 3,
  steerRateMps: 1.5,
  maxLeanRad: 0.5,
  leanRatePerS: 1,
};

describe('T31 D1 acceptance', () => {
  it('exports the agreed constants', () => {
    const exports: Record<string, unknown> = shared;
    expect(exports['TANDEM_CONSTANTS']).toEqual({
      passengerStaminaFactor: 0.4,
      passengerBodyKg: 60,
      stoppedSpeedMps: 0.5,
      boardRadiusM: 10,
      swapHintStamina: 30,
      accelFactor: 0.85,
      gradeSpeedFactorMul: 1.3,
    });
  });
  it('simulates only the passenger body at 40% riding stamina cost', () => {
    const step = api('stepPassenger');
    const state = initial();
    const before = { ...state, bike: { ...state.bike }, faults: [...state.faults] };
    const driver = shared.stepSim(state, riding, difficulty).state;
    const result = step(state, riding, difficulty);
    // 1200 * TIME_SCALE(3) / 3600 = 1 game hour: -6, -8, -12.
    expect(driver.stamina).toBe(94);
    expect(result.state.stamina).toBeCloseTo(97.6);
    expect(state.stamina - result.state.stamina).toBeCloseTo(
      (state.stamina - driver.stamina) * 0.4,
    );
    expect(result.state).toEqual({
      ...state,
      stamina: result.state.stamina,
      satiety: 72,
      hydration: 68,
      clockMin: 480,
      odometerM: 1123,
    });
    expect(result.state.satiety).toBe(driver.satiety);
    expect(result.state.hydration).toBe(driver.hydration);
    expect(result.state.clockMin).toBe(driver.clockMin);
    expect(result.events).toEqual([]);
    expect(state).toEqual(before);
  });
  it.each(['idle', 'riding'] as const)(
    'scales negative stamina rates for %s, including penalties',
    (activity) => {
      const step = api('stepPassenger');
      const state = { ...initial(), clockMin: 1200, satiety: 20, hydration: 20 };
      const input = {
        ...riding,
        activity,
        distanceM: 0,
        realDtS: 60,
        raining: true,
        roadRoughness: 0.5,
        coldStaminaMul: 2,
      };
      const driver = shared.stepSim(state, input, difficulty).state;
      const passenger = step(state, input, difficulty).state;
      expect(state.stamina - passenger.stamina).toBeCloseTo((state.stamina - driver.stamina) * 0.4);
      expect(passenger.satiety).toBe(driver.satiety);
      expect(passenger.hydration).toBe(driver.hydration);
    },
  );
  it('emits exhausted only on the first transition to zero, even with an emptying broken bike', () => {
    const step = api('stepPassenger');
    const state = {
      ...initial(),
      fuelL: 0.001,
      stamina: 1,
      bike: { tyre: 0, brake: 0, chain: 0, oil: 0 },
      faults: [],
    };
    const input = { ...riding, distanceM: 1_000_000 };
    const driver = shared.stepSim(state, input, difficulty);
    expect(driver.events).toContainEqual({ type: 'outOfFuel' });
    expect(driver.events.some((event) => event.type === 'breakdown')).toBe(true);
    const first = step(state, input, difficulty);
    expect(first.state).toEqual({
      ...state,
      stamina: 0,
      satiety: 72,
      hydration: 68,
      clockMin: 480,
      odometerM: 1_000_123,
    });
    expect(first.events).toEqual([{ type: 'exhausted' }]);
    expect(step(first.state, input, difficulty).events).toEqual([]);
  });
  it.each([
    ['resting', 65, 72, 68],
    ['sleeping', 62.5, 76, 74],
  ] as const)('keeps full %s recovery', (activity, stamina, satiety, hydration) => {
    const step = api('stepPassenger');
    const state = { ...initial(), stamina: 50 };
    const input = { ...riding, activity, distanceM: 0 };
    const driver = shared.stepSim(state, input, difficulty).state;
    const passenger = step(state, input, difficulty);
    expect(passenger.state.stamina).toBe(stamina);
    expect(passenger.state.stamina).toBe(driver.stamina);
    expect(passenger.state.satiety).toBe(satiety);
    expect(passenger.state.satiety).toBe(driver.satiety);
    expect(passenger.state.hydration).toBe(hydration);
    expect(passenger.state.hydration).toBe(driver.hydration);
    expect(passenger.state.clockMin).toBe(driver.clockMin);
    expect(passenger.events).toEqual([]);
  });
  it('round-trips bike shares and replaces only fuel, condition and faults', () => {
    const of = api('bikeShareOf');
    const withShare = api('withBikeShare');
    const state = initial();
    const before = { ...state, bike: { ...state.bike }, faults: [...state.faults] };
    expect(of(state)).toEqual({ fuelL: 4, bike: state.bike, faults: ['flatTyre'] });
    expect(withShare(state, of(state))).toEqual(state);
    const share: BikeShare = {
      fuelL: 1.5,
      bike: { tyre: 10, brake: 20, chain: 30, oil: 40 },
      faults: ['overheat'],
    };
    expect(withShare(state, share)).toEqual({ ...state, ...share });
    expect(state).toEqual(before);
    for (const fuelL of [0, shared.SIM_CONSTANTS.tankL]) {
      expect(withShare(state, { ...share, fuelL }).fuelL).toBe(fuelL);
    }
  });
  it.each([-1, shared.SIM_CONSTANTS.tankL + 0.01, NaN])(
    'rejects invalid shared fuel %s',
    (fuelL) => {
      const withShare = api('withBikeShare');
      const state = initial();
      expect(() => withShare(state, { fuelL, bike: state.bike, faults: [] })).toThrow(RangeError);
    },
  );
  it.each(['tyre', 'brake', 'chain', 'oil'] as const)('validates shared %s condition', (part) => {
    const withShare = api('withBikeShare');
    const state = initial();
    for (const value of [-1, 100.01, NaN]) {
      expect(() =>
        withShare(state, { fuelL: 1, bike: { ...state.bike, [part]: value }, faults: [] }),
      ).toThrow(RangeError);
    }
    for (const value of [0, 100]) {
      expect(
        withShare(state, { fuelL: 1, bike: { ...state.bike, [part]: value }, faults: [] }).bike[
          part
        ],
      ).toBe(value);
    }
  });
  it('adds both packs and the passenger body', () => {
    const load = api('tandemLoadKg');
    expect(load(5, 3)).toBe(68);
    expect(load(0, 0)).toBe(60);
  });
  it.each([
    [-1, 3],
    [5, -1],
    [NaN, 3],
    [5, NaN],
  ])('rejects invalid packs %s / %s', (a, b) => {
    const load = api('tandemLoadKg');
    expect(() => load(a, b)).toThrow(RangeError);
  });
  it('adjusts only acceleration and uphill cap without mutating params', () => {
    const adjust = api('tandemMotorbikeParams');
    const original = { ...params };
    const adjusted = adjust(original);
    expect(adjusted.accelMps2).toBeCloseTo(1.7);
    expect(adjusted.gradeSpeedFactor).toBeCloseTo(3.9);
    expect(adjusted).toEqual({
      ...params,
      accelMps2: adjusted.accelMps2,
      gradeSpeedFactor: adjusted.gradeSpeedFactor,
    });
    expect(original).toEqual(params);
  });
  it('climbs more slowly at full throttle over the same steps', () => {
    const adjust = api('tandemMotorbikeParams');
    const climb = (p: MotorbikeParams) => {
      let state = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
      for (let i = 0; i < 200; i += 1) {
        state = shared.stepRide(
          state,
          { throttle: 1, brake: 0, steer: 0 },
          {
            params: p,
            grade: 0.1,
            dtS: 0.1,
            curvaturePerM: 0,
            routeLengthM: 10000,
            roadHalfWidthM: 3,
          },
        );
      }
      return state;
    };
    const solo = climb(params);
    const tandem = climb(adjust(params));
    // Uphill caps: 20*(1-3*0.1)=14; 20*(1-3.9*0.1)=12.2 m/s.
    expect(solo.speedMps).toBeCloseTo(14);
    expect(tandem.speedMps).toBeCloseTo(12.2);
    expect(tandem.speedMps).toBeLessThan(solo.speedMps);
    expect(tandem.distM).toBeLessThan(solo.distM);
  });
  it('uses more fuel with both packs and passenger weight', () => {
    const load = api('tandemLoadKg');
    const solo = shared.fuelUsedL(riding, difficulty);
    const tandem = shared.fuelUsedL({ ...riding, loadKg: load(5, 3) }, difficulty);
    // 1 km * 2.7/100 L/km * (1+0.005*load).
    expect(solo).toBeCloseTo(0.027675);
    expect(tandem).toBeCloseTo(0.03618);
    expect(tandem).toBeGreaterThan(solo);
  });
  it.each([
    { tier: 'light', impact: 10, stamina: 100, injury: undefined, recoverMin: 2 },
    { tier: 'scrape', impact: 25, stamina: 90, injury: undefined, recoverMin: 5 },
    { tier: 'heavy', impact: 50, stamina: 70, injury: 'injured', recoverMin: 15 },
  ] as const)(
    'applies $tier body effects without touching the vehicle or RNG',
    ({ tier, impact, stamina, injury, recoverMin }) => {
      const crash = api('applyPassengerCrash');
      const state = initial();
      const before = { ...state, bike: { ...state.bike }, faults: [...state.faults] };
      const driver = shared.applyCrash(state, impact, difficulty);
      const passenger = crash(state, tier);
      expect(driver.tier).toBe(tier);
      expect(passenger.recoverMin).toBe(recoverMin);
      expect(passenger.recoverMin).toBe(driver.recoverMin);
      expect(passenger.state.stamina).toBe(stamina);
      expect(passenger.state.stamina).toBe(driver.state.stamina);
      expect(passenger.state.injury).toBe(injury);
      expect(passenger.state.injury).toBe(driver.state.injury);
      expect(passenger.state.clockMin).toBe(420 + recoverMin);
      expect(passenger.state.clockMin).toBe(driver.state.clockMin);
      expect(passenger.state).toEqual({
        ...state,
        ...(injury === undefined ? {} : { injury }),
        stamina,
        clockMin: 420 + recoverMin,
      });
      expect(state).toEqual(before);
    },
  );
  it('escalates a second heavy crash to severe and caps stamina at 40', () => {
    const crash = api('applyPassengerCrash');
    const first = crash(initial(), 'heavy').state;
    const second = crash(first, 'heavy');
    const driver = shared.applyCrash(first, 50, difficulty);
    expect(second.state).toEqual({ ...first, stamina: 40, injury: 'severe', clockMin: 450 });
    expect(second.state.stamina).toBe(driver.state.stamina);
    expect(second.state.injury).toBe(driver.state.injury);
    expect(second.state.clockMin).toBe(driver.state.clockMin);
    expect(second.recoverMin).toBe(driver.recoverMin);
  });
  it.each([
    [0, true],
    [0.49, true],
    [0.5, false],
    [1, false],
  ] as const)('isStopped(%s) = %s', (speed, expected) => {
    expect(api('isStopped')(speed)).toBe(expected);
  });
  it.each([-1, NaN])('rejects invalid stopped speed %s', (speed) => {
    const stopped = api('isStopped');
    expect(() => stopped(speed)).toThrow(RangeError);
  });
  it.each([
    [0.49, true, false, true],
    [0.5, true, false, false],
    [0, false, false, false],
    [0, true, true, false],
  ] as const)(
    'swap speed=%s connected=%s busy=%s -> %s',
    (speedMps, partnerConnected, busy, expected) => {
      expect(api('canSwap')({ speedMps, partnerConnected, busy })).toBe(expected);
    },
  );
  it.each([
    [0.49, false, true],
    [0.5, false, false],
    [0, true, false],
  ] as const)('dismount speed=%s busy=%s -> %s', (speedMps, busy, expected) => {
    expect(api('canDismount')({ speedMps, busy })).toBe(expected);
  });
  it.each([
    [0.49, 10, false, false, false, true],
    [0.5, 10, false, false, false, false],
    [0, 10.01, false, false, false, false],
    [0, 10, true, false, false, false],
    [0, 10, false, true, false, false],
    [0, 10, false, false, true, false],
  ] as const)(
    'board speed=%s distance=%s occupied=%s rented=%s support=%s -> %s',
    (
      driverSpeedMps,
      distanceM,
      driverHasPassenger,
      walkerRentedBike,
      walkerOnSupportRide,
      expected,
    ) => {
      expect(
        api('canBoard')({
          driverSpeedMps,
          distanceM,
          driverHasPassenger,
          walkerRentedBike,
          walkerOnSupportRide,
        }),
      ).toBe(expected);
    },
  );
  it.each([
    [29, 80, true],
    [30, 80, false],
    [20, 15, false],
    [20, 20, false],
  ] as const)('suggests swap for %s / %s -> %s', (driverStamina, passengerStamina, expected) => {
    expect(api('suggestSwap')({ driverStamina, passengerStamina })).toBe(expected);
  });
  const services: readonly [StopService, 'driver' | 'self'][] = [
    ['fuel', 'driver'],
    ['repair', 'driver'],
    ['meal', 'self'],
    ['lodging', 'self'],
    ['rest', 'self'],
    ['first-aid', 'self'],
  ];
  it.each(services)('assigns payer for %s to %s', (service, payer) => {
    expect(api('servicePayer')(service)).toBe(payer);
  });
  for (const role of ['driver', 'passenger'] as const) {
    it.each(services)(`${role} access to %s`, (service, payer) => {
      expect(api('canUseService')(role, service)).toBe(role === 'driver' || payer === 'self');
    });
  }
  it.each([
    [300000, 150000, 150000],
    [300001, 150001, 150000],
    [0, 0, 0],
  ])('splits rental %s into %s / %s', (rental, firstDriverVnd, passengerVnd) => {
    expect(api('splitRental')(rental)).toEqual({ firstDriverVnd, passengerVnd });
  });
  it.each([1.5, -1, NaN, Infinity])('rejects invalid rental %s', (rental) => {
    const split = api('splitRental');
    expect(() => split(rental)).toThrow(RangeError);
  });
});
