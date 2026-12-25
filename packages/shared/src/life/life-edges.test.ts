import { describe, expect, it } from 'vitest';
import {
  createRoadsideLife,
  createTraffic,
  insideObstacle,
  lifeDensity,
  obstacleDistanceM,
  parseLifeRules,
  stepTraffic,
} from '../index.ts';
import type { Obstacle, TrafficContext, TrafficState, Vehicle } from '../index.ts';
import { fork, hairpin, lifeRules, profileOf } from './fixtures.ts';
import { pickWeighted, placeRandom } from './random.ts';

describe('obstacleDistanceM', () => {
  const box: Obstacle = {
    shape: 'box',
    kind: 'house',
    x: 10,
    y: 20,
    halfWidthM: 2,
    halfLengthM: 5,
    headingRad: Math.PI / 2,
  };
  it('measures to the nearest side or corner of a turned box, and to a circle', () => {
    // Turned a quarter, the long side runs east.
    expect(obstacleDistanceM(box, 18, 20)).toBeCloseTo(3);
    expect(obstacleDistanceM(box, 10, 26)).toBeCloseTo(4);
    expect(obstacleDistanceM(box, 18, 26)).toBeCloseTo(5);
    const circle: Obstacle = { shape: 'circle', kind: 'tree', x: 0, y: 0, radiusM: 2 };
    expect(obstacleDistanceM(circle, 3, 4)).toBeCloseTo(3);
    expect(obstacleDistanceM(circle, 1, 0)).toBe(0);
  });
  it('is zero exactly where insideObstacle says inside', () => {
    for (let x = 3; x <= 17; x += 0.5) {
      for (let y = 15; y <= 25; y += 0.7) {
        expect(obstacleDistanceM(box, x, y) === 0).toBe(insideObstacle(box, x, y));
      }
    }
  });
  it('rejects broken points', () => {
    expect(() => obstacleDistanceM(box, NaN, 0)).toThrow(RangeError);
  });
});

describe('opening hours', () => {
  const scene = {
    village: 1,
    raining: false,
    season: 'lua-chin' as const,
    market: false,
  };
  const at = (fromMin: number, toMin: number, clockMin: number) =>
    lifeDensity({ ...profileOf('dog'), hours: { fromMin, toMin } }, { ...scene, clockMin });
  it('may run past midnight', () => {
    expect(at(20 * 60, 26 * 60, 23 * 60)).toBeGreaterThan(0);
    expect(at(20 * 60, 26 * 60, 60)).toBeGreaterThan(0);
    expect(at(20 * 60, 26 * 60, 12 * 60)).toBe(0);
  });
  it('do not fade at midnight when they cover the whole day', () => {
    expect(at(0, 24 * 60, 0)).toBeCloseTo(at(0, 24 * 60, 12 * 60));
  });
  it('cannot be longer than a day or empty', () => {
    for (const hours of [
      { fromMin: 60, toMin: 1560 },
      { fromMin: 60, toMin: 60 },
    ]) {
      const profiles = lifeRules.profiles.map((p) => ({ ...p, hours }));
      expect(() => parseLifeRules({ ...lifeRules, profiles })).toThrow();
    }
  });
});

describe('random streams', () => {
  it('separate places and seeds, including seeds beyond 32 bits', () => {
    const first = (seed: number, key: string) => placeRandom(seed, key)();
    expect(first(1, 'a')).toBe(first(1, 'a'));
    const seeds = [1, 2, -1, 2 ** 32 + 1, Number.MAX_SAFE_INTEGER];
    expect(new Set(seeds.map((seed) => first(seed, 'a'))).size).toBe(seeds.length);
    expect(first(1, 'a')).not.toBe(first(1, 'b'));
  });
  it('never pick a zero weight', () => {
    expect(pickWeighted([0, 2, 0], 0)).toBe(1);
    expect(pickWeighted([0, 2, 0], 0.999999)).toBe(1);
    expect(pickWeighted([1, 3], 0.2)).toBe(0);
    expect(pickWeighted([1, 3], 0.3)).toBe(1);
    expect(pickWeighted([0, 0], 0.5)).toBe(-1);
  });
});

it('gives the same people on a hairpin whichever chunk is asked for first', () => {
  const life = () =>
    createRoadsideLife({
      network: hairpin,
      rules: lifeRules,
      seed: 5,
      villageAt: () => 0.5,
      obstacles: [],
      stalls: [],
      hasRail: () => false,
    });
  const forward = life();
  const backward = life();
  const reversed = [2, 1, 0].map((i) => [backward.herds('cua', i), backward.chunk('cua', i)]);
  expect([0, 1, 2].map((i) => [forward.herds('cua', i), forward.chunk('cua', i)])).toEqual(
    reversed.reverse(),
  );
});

describe('traffic at a junction', () => {
  const car = (over: Partial<Vehicle>): Vehicle => ({
    id: 1,
    kind: 'truck',
    segmentId: 'chinh',
    distM: 1070,
    dir: -1,
    speedMps: 7,
    flashing: false,
    ...over,
  });
  const context = (holds: TrafficContext['holds'] = []): TrafficContext => ({
    network: fork,
    rider: { segmentId: 'chinh', distM: 900, dir: 1 },
    dtS: 0.1,
    density: 0,
    vehicles: lifeRules.vehicles,
    holds,
  });
  const run = (vehicles: Vehicle[], steps: number, holds?: TrafficContext['holds']) => {
    const states: TrafficState[] = [{ ...createTraffic(1), vehicles, nextId: 10 }];
    for (let i = 0; i < steps; i++) states.push(stepTraffic(states.at(-1)!, context(holds)));
    return states;
  };
  const branch = car({ id: 2, segmentId: 'nhanh', distM: 45, dir: -1 });

  it('lets the main road through before a vehicle joins from the side', () => {
    const states = run([car({ distM: 1050 }), branch], 600);
    const waited = states.some((s) => s.vehicles.some((v) => v.id === 2 && v.speedMps < 0.5));
    expect(waited).toBe(true);
    const joined = states.find((s) =>
      s.vehicles.some((v) => v.id === 2 && v.segmentId === 'chinh'),
    );
    if (!joined) throw new Error('The side road never got its turn');
    expect(joined.vehicles.find((v) => v.id === 1)?.distM).toBeLessThan(985);
  });

  it('sees a herd beyond the junction', () => {
    const last = run([branch], 600, [
      { segmentId: 'chinh', distM: 1015 },
      { segmentId: 'chinh', distM: 985 },
    ]).at(-1)!;
    const vehicle = last.vehicles[0];
    if (!vehicle) throw new Error('The vehicle is gone');
    expect(vehicle.speedMps).toBe(0);
    const pastJunctionM = vehicle.segmentId === 'nhanh' ? -vehicle.distM : 1;
    expect(pastJunctionM).toBeLessThan(15 - 3 - 4);
  });
});
