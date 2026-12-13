import { describe, expect, it } from 'vitest';
import * as shared from '../index.ts';
import type {
  DifficultyParams,
  Dir,
  JunctionExit,
  NetPos,
  NetworkSegment,
  RoadNetwork,
  SimEvent,
  SimInput,
  SimResult,
  SimState,
} from '../index.ts';

interface RentalPoint {
  id: string;
  stopId: string;
  segmentId: string;
  distM: number;
}
interface NearestRental {
  rental: RentalPoint;
  distanceM: number;
}
interface StrandedApi {
  parseRentalPoints(data: unknown): RentalPoint[];
  walkAdvanceM(realDtS: number, stamina: number): number;
  stepWalker(
    state: SimState,
    input: SimInput,
    difficulty: DifficultyParams,
  ): { state: SimState; events: SimEvent[] };
  supportWaitMin(seed: number): { waitMin: number; seed: number };
  supportFareVnd(distanceM: number): number;
  nearestRentalByRoad(
    network: RoadNetwork,
    pos: NetPos,
    rentals: RentalPoint[],
  ): NearestRental | null;
  directedDistanceM(network: RoadNetwork, pos: NetPos, target: NetPos): number;
  exitToward(network: RoadNetwork, exits: JunctionExit[], target: NetPos): JunctionExit | undefined;
  directionToward(network: RoadNetwork, pos: NetPos, target: NetPos): Dir;
  planSupportRide(
    network: RoadNetwork,
    pos: NetPos,
    rentals: RentalPoint[],
  ): (NearestRental & { fareVnd: number; dir: Dir }) | null;
  atRentalPoint(pos: NetPos, rentals: RentalPoint[]): RentalPoint | undefined;
  rentBikeAt(state: SimState, bike: { rentalVnd: number }, seed: number): SimResult;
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
interface RentalSchema {
  safeParse(data: unknown): { success: boolean };
}
function isRentalSchema(value: unknown): value is RentalSchema {
  return (
    typeof value === 'object' &&
    value !== null &&
    'safeParse' in value &&
    typeof value.safeParse === 'function'
  );
}
function rentalSchema(): RentalSchema {
  const exports: Record<string, unknown> = shared;
  const value = exports['RentalPointSchema'];
  if (!isRentalSchema(value)) throw new Error('T31 D2 chưa có code: RentalPointSchema');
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
const input: SimInput = {
  realDtS: 60,
  distanceM: 225,
  speedKmh: 4.5,
  grade: 0,
  brake: 0.5,
  roadRoughness: 0.2,
  raining: true,
  hasRaincoat: false,
  activity: 'riding',
  loadKg: 10,
  coldStaminaMul: 1.25,
};
function state(): SimState {
  return {
    ...shared.createInitialState(difficulty, 31, 6),
    fuelL: 0,
    stamina: 50,
    odometerM: 1234,
    bike: { tyre: 30, brake: 40, chain: 50, oil: 60 },
    faults: ['flatTyre', 'brokenChain'],
  };
}
function pos(segmentId: string, distM: number, dir: Dir = 1): NetPos {
  return { segmentId, distM, dir };
}
function rental(id: string, segmentId: string, distM: number): RentalPoint {
  return { id, stopId: id, segmentId, distM };
}
function segment(id: string, x: number, y: number, dx: number, dy: number): NetworkSegment {
  const lengthM = Math.hypot(dx, dy);
  const count = Math.ceil(lengthM / 10);
  return {
    id,
    name: id,
    lengthM,
    stops: [],
    points: Array.from({ length: count + 1 }, (_, i) => ({
      lat: (y + (dy * i) / count) / 111_320,
      lon: (x + (dx * i) / count) / 111_320,
      x: x + (dx * i) / count,
      y: y + (dy * i) / count,
      elevM: 100,
      distM: (lengthM * i) / count,
    })),
  };
}
function fixture(): RoadNetwork {
  return {
    schemaVersion: 1,
    id: 'stranded-network',
    name: 'Stranded fixture',
    attribution: ['Synthetic test data'],
    generatedAt: '2026-12-13T00:00:00Z',
    origin: { lat: 0, lon: 0 },
    segments: [segment('main', 0, 0, 1000, 0), segment('north', 300, 0, 0, 400)],
    junctions: [
      {
        id: 'north-turn',
        attachments: [
          { segmentId: 'main', distM: 300 },
          { segmentId: 'north', distM: 0 },
        ],
      },
    ],
  };
}

describe('T31 D2 walking and body', () => {
  it('exports the agreed constants and walking HUD speed', () => {
    const exports: Record<string, unknown> = shared;
    if (exports['STRANDED_CONSTANTS'] === undefined)
      throw new Error('T31 D2 chưa có code: STRANDED_CONSTANTS');
    expect(exports['STRANDED_CONSTANTS']).toEqual({
      walkSpeedMps: 1.25,
      walkStaminaMul: 2,
      supportWaitMinMin: 10,
      supportWaitMaxMin: 20,
      supportVndPerKm: 8000,
      supportMinFareVnd: 30000,
      rentalArriveRadiusM: 80,
    });
    expect(1.25 * 3.6).toBe(4.5);
    expect(shared.SPEED_SCALE).toBe(3);
  });
  it('walks 7.5 world metres in two seconds, stops at zero stamina', () => {
    const walk = api('walkAdvanceM');
    expect(walk(2, 50)).toBe(1.25 * shared.SPEED_SCALE * 2);
    expect(walk(2, 50)).toBe(7.5);
    expect(walk(2, 0)).toBe(0);
    expect(walk(0, 50)).toBe(0);
  });
  it.each([
    [-1, 50],
    [NaN, 50],
    [2, -1],
    [2, NaN],
  ])('rejects invalid walking dt/stamina %s/%s', (dt, stamina) => {
    const walk = api('walkAdvanceM');
    expect(() => walk(dt, stamina)).toThrow(RangeError);
  });
  it.each(['riding', 'idle'] as const)('doubles negative stamina loss for %s only', (activity) => {
    const walk = api('stepWalker');
    const before = state();
    const tick = { ...input, activity, distanceM: activity === 'riding' ? 225 : 0 };
    const rider = shared.stepSim(before, tick, difficulty);
    const result = walk(before, tick, difficulty);
    expect(before.stamina - rider.state.stamina).toBeGreaterThan(0);
    expect(before.stamina - result.state.stamina).toBeCloseTo(
      2 * (before.stamina - rider.state.stamina),
      10,
    );
    // 60 real seconds = .05 game hours; riding loss = 6 × 1.5 × 1.25 × 1.5 × 1.2 × .05.
    if (activity === 'riding') expect(result.state.stamina).toBeCloseTo(47.975, 10);
    expect(result.state).toEqual({
      ...before,
      stamina: result.state.stamina,
      satiety: rider.state.satiety,
      hydration: rider.state.hydration,
      clockMin: rider.state.clockMin,
      odometerM: before.odometerM + tick.distanceM,
    });
    expect(result.events).toEqual([]);
    expect(before).toEqual(state());
  });
  it.each(['resting', 'sleeping'] as const)('preserves normal recovery during %s', (activity) => {
    const walk = api('stepWalker');
    const before = state();
    const tick = { ...input, activity, distanceM: 0 };
    const rider = shared.stepSim(before, tick, difficulty);
    const result = walk(before, tick, difficulty);
    expect(result.state.stamina).toBeGreaterThan(before.stamina);
    expect(result.state.stamina).toBeCloseTo(rider.state.stamina, 10);
    expect(result.state.satiety).toBe(rider.state.satiety);
    expect(result.state.hydration).toBe(rider.state.hydration);
    expect(result.state.clockMin).toBe(rider.state.clockMin);
    expect(result.state.fuelL).toBe(before.fuelL);
    expect(result.state.bike).toEqual(before.bike);
    expect(result.state.faults).toEqual(before.faults);
    expect(result.state.rngSeed).toBe(before.rngSeed);
    expect(result.events).toEqual([]);
  });
  it('emits only exhausted on crossing zero, without repeating it at zero', () => {
    const walk = api('stepWalker');
    const result = walk({ ...state(), stamina: 0.01 }, input, difficulty);
    expect(result.state.stamina).toBe(0);
    expect(result.events).toEqual([{ type: 'exhausted' }]);
    expect(walk(result.state, input, difficulty).events).toEqual([]);
  });
});

describe('T31 D2 support wait and fare', () => {
  it.each([0, 1, 31, 0xffffffff])(
    'draws a deterministic integer 10–20 minute wait from seed %s',
    (seed) => {
      const wait = api('supportWaitMin');
      const result = wait(seed);
      expect(result).toEqual(wait(seed));
      expect(Number.isInteger(result.waitMin)).toBe(true);
      expect(result.waitMin).toBeGreaterThanOrEqual(10);
      expect(result.waitMin).toBeLessThanOrEqual(20);
      expect(result.seed).not.toBe(seed);
      expect(result.seed).toBe(shared.nextRandom(seed).seed);
    },
  );
  it.each([
    [0, 30000],
    [2500, 30000],
    [10000, 80000],
    [10050, 81000],
  ])('charges %s metres at %s VND', (distanceM, fare) => {
    expect(api('supportFareVnd')(distanceM)).toBe(fare);
  });
  it.each([-1, NaN])('rejects invalid fare distance %s', (distanceM) => {
    const fare = api('supportFareVnd');
    expect(() => fare(distanceM)).toThrow(RangeError);
  });
});

describe('T31 D2 road routing', () => {
  it('validates the fixture: the nearer bird-flight rental is farther by road', () => {
    const net = fixture();
    expect(() => shared.parseRoadNetwork(net)).not.toThrow();
    // Walker (500,0); north rental (300,100); main rental (750,0).
    expect(Math.hypot(200, 100)).toBeLessThan(250);
    expect(shared.networkDistanceM(net, pos('main', 500), pos('north', 100))).toBe(300);
    expect(shared.networkDistanceM(net, pos('main', 500), pos('main', 750))).toBe(250);
  });
  it('chooses road distance over bird-flight proximity', () => {
    const nearAir = rental('near-air', 'north', 100);
    const nearRoad = rental('near-road', 'main', 750);
    expect(api('nearestRentalByRoad')(fixture(), pos('main', 500), [nearAir, nearRoad])).toEqual({
      rental: nearRoad,
      distanceM: 250,
    });
  });
  it('returns null for no rentals and preserves the first rental on a tie', () => {
    const nearest = api('nearestRentalByRoad');
    expect(nearest(fixture(), pos('main', 500), [])).toBeNull();
    const first = rental('first', 'main', 400);
    const second = rental('second', 'main', 600);
    expect(nearest(fixture(), pos('main', 500), [first, second])).toEqual({
      rental: first,
      distanceM: 100,
    });
    expect(nearest(fixture(), pos('main', 500), [second, first])).toEqual({
      rental: second,
      distanceM: 100,
    });
  });
  it.each([
    [pos('main', 200), pos('main', 250), 50],
    [pos('main', 200, -1), pos('main', 150), 50],
    [pos('main', 200), pos('main', 200), 0],
    [pos('main', 200), pos('main', 100), 300], // 100 to junction + 200 back.
    [pos('main', 200, -1), pos('main', 250), 450], // 200 to start + 250 back.
    [pos('main', 200), pos('north', 100), 200],
    [pos('main', 300), pos('north', 100), 1500], // Must leave current junction: 700 + 800.
    [pos('main', 300, -1), pos('north', 100), 700],
    [pos('main', 1000), pos('north', 100), 800], // Outward dead end can turn immediately.
    [pos('main', 0, -1), pos('north', 100), 400],
    [pos('north', 0), pos('main', 200), 900], // Current attachment must be skipped.
  ])('directed distance from %j to %j is %s m', (from, target, expected) => {
    expect(api('directedDistanceM')(fixture(), from, target)).toBe(expected);
  });
  it('chooses the branch toward a target 100 m from the junction despite equal undirected distances', () => {
    const choose = api('exitToward');
    const net = fixture();
    const exits = shared.junctionExits(net, 'north-turn', pos('main', 300));
    const target = pos('north', 100);
    expect(exits.map((exit) => exit.segmentId)).toEqual(['main', 'north']);
    expect(exits.map((exit) => shared.networkDistanceM(net, exit, target))).toEqual([100, 100]);
    expect(choose(net, exits, target)).toEqual(exits[1]);
    expect(choose(net, [], target)).toBeUndefined();
  });
  it('preserves first exit on a directed-distance tie', () => {
    const choose = api('exitToward');
    const net = fixture();
    const exits = shared.junctionExits(net, 'north-turn', pos('main', 300));
    const first = exits[1];
    if (first === undefined) throw new Error('Missing fixture north exit');
    const second = { ...first, turn: 'right' as const, headingDeltaRad: -Math.PI / 2 };
    expect(choose(net, [first, second], pos('north', 100))).toBe(first);
    expect(choose(net, [second, first], pos('north', 100))).toBe(second);
  });
  it.each([
    [pos('main', 200, -1), pos('main', 250), 1],
    [pos('main', 200), pos('main', 150), -1],
    [pos('main', 200), pos('main', 200), 1],
    [pos('main', 200, -1), pos('main', 200), -1],
    [pos('main', 500), pos('north', 100), -1],
    [pos('main', 200, -1), pos('north', 100), 1],
  ])('chooses direction from %j toward %j: %s', (from, target, expected) => {
    expect(api('directionToward')(fixture(), from, target)).toBe(expected);
  });
  it('plans the nearest road rental, fare and initial direction; empty rentals return null', () => {
    const plan = api('planSupportRide');
    const net = fixture();
    const from = pos('main', 500);
    const rentals = [rental('north-rental', 'north', 100), rental('far-rental', 'main', 900)];
    const nearest = api('nearestRentalByRoad')(net, from, rentals);
    if (nearest === null) throw new Error('Expected a reachable fixture rental');
    const result = plan(net, from, rentals);
    expect(result).toEqual({
      ...nearest,
      fareVnd: api('supportFareVnd')(nearest.distanceM),
      dir: api('directionToward')(net, from, pos(nearest.rental.segmentId, nearest.rental.distM)),
    });
    expect(result).toEqual({ rental: rentals[0], distanceM: 300, fareVnd: 30000, dir: -1 });
    expect(plan(net, from, [])).toBeNull();
  });
});

describe('T31 D2 rental arrival and purchase', () => {
  it.each([220, 380])('recognizes arrival at the inclusive 80 m boundary (%s)', (distM) => {
    const point = rental('rental', 'main', 300);
    expect(api('atRentalPoint')(pos('main', distM), [point])).toEqual(point);
  });
  it('rejects 80.1 m away, a different segment, and empty rentals', () => {
    const at = api('atRentalPoint');
    const points = [rental('rental', 'main', 300)];
    expect(at(pos('main', 380.1), points)).toBeUndefined();
    expect(at(pos('north', 300), points)).toBeUndefined();
    expect(at(pos('main', 300), [])).toBeUndefined();
  });
  it('rejects insufficient funds without changing the state', () => {
    const rent = api('rentBikeAt');
    const before = { ...state(), moneyVnd: 99999 };
    const snapshot = { ...before, bike: { ...before.bike }, faults: [...before.faults] };
    expect(rent(before, { rentalVnd: 100000 }, 42)).toEqual({
      ok: false,
      reason: 'insufficientFunds',
    });
    expect(before).toEqual(snapshot);
  });
  it.each([100000, 150000])(
    'rents with %s VND, fills tank, draws condition and clears faults',
    (moneyVnd) => {
      const rent = api('rentBikeAt');
      const before = { ...state(), moneyVnd };
      const snapshot = { ...before, bike: { ...before.bike }, faults: [...before.faults] };
      const result = rent(before, { rentalVnd: 100000 }, 42);
      if (!result.ok) throw new Error(`Rental unexpectedly failed: ${result.reason}`);
      expect(result.state).toEqual({
        ...before,
        moneyVnd: moneyVnd - 100000,
        fuelL: shared.SIM_CONSTANTS.tankL,
        bike: shared.rentalCondition(42),
        faults: [],
      });
      expect(before).toEqual(snapshot);
    },
  );
});

describe('T31 D2 strict rental data schema', () => {
  const valid = rental('tp-ha-giang-rental', 'ha-giang', 0);
  it('exports a Zod schema, parses valid points and an empty list', () => {
    const schema = rentalSchema();
    const parse = api('parseRentalPoints');
    expect(schema.safeParse(valid).success).toBe(true);
    expect(parse([valid])).toEqual([valid]);
    expect(parse([])).toEqual([]);
  });
  it.each([
    { ...valid, id: 'Bad Slug' },
    { ...valid, stopId: '' },
    { ...valid, segmentId: 'Not A Slug' },
    { ...valid, distM: -1 },
    { ...valid, distM: NaN },
    { ...valid, distM: Infinity },
    { ...valid, distM: '10' },
    { ...valid, extra: true },
  ])('rejects invalid point %j through schema and parser', (point) => {
    const schema = rentalSchema();
    const parse = api('parseRentalPoints');
    expect(schema.safeParse(point).success).toBe(false);
    expect(() => parse([point])).toThrow(/Invalid rental points/);
  });
  it.each([
    { data: null },
    { data: {} },
    { data: 'rentals' },
    { data: [null] },
    { data: [{ id: 'missing-fields' }] },
  ])('rejects invalid collection $data', ({ data }) => {
    const parse = api('parseRentalPoints');
    expect(() => parse(data)).toThrow(/Invalid rental points/);
  });
  it('rejects duplicate ids even if segment, distance and stop differ', () => {
    const parse = api('parseRentalPoints');
    expect(() =>
      parse([valid, { ...valid, stopId: 'other-stop', segmentId: 'north', distM: 100 }]),
    ).toThrow(/Invalid rental points/);
  });
});
