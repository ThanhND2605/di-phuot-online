import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  LIFE_KINDS,
  VEHICLE_KINDS,
  isMarketDay,
  lifeDensity,
  parseLifeRules,
  trafficDensity,
} from '../index.ts';
import type { LifeProfile, LifeScene } from '../index.ts';
import { lifeRules, profileOf } from './fixtures.ts';

const DAY = 1440;
const scene = (over: Partial<LifeScene> = {}): LifeScene => ({
  village: 0,
  clockMin: 7 * 60,
  raining: false,
  season: 'lua-chin',
  market: false,
  ...over,
});
const profile = (over: Partial<LifeProfile> = {}): LifeProfile => ({
  ...profileOf('walker'),
  place: { village: 0.8, country: 0.2 },
  hours: { fromMin: 5 * 60, toMin: 18 * 60 },
  rainMul: 0.25,
  seasonMul: { 'nuoc-do': 0.5 },
  ...over,
});

describe('parseLifeRules', () => {
  it('accepts a complete catalogue and returns every kind once', () => {
    const rules = parseLifeRules(lifeRules);
    expect(rules.profiles.map((p) => p.kind).sort()).toEqual([...LIFE_KINDS].sort());
    expect(rules.vehicles.map((v) => v.kind).sort()).toEqual([...VEHICLE_KINDS].sort());
  });

  it.each([
    ['a missing kind', { ...lifeRules, profiles: lifeRules.profiles.slice(1) }],
    ['a repeated kind', { ...lifeRules, profiles: [...lifeRules.profiles, lifeRules.profiles[0]] }],
    ['a missing vehicle', { ...lifeRules, vehicles: lifeRules.vehicles.slice(1) }],
    [
      'a repeated vehicle',
      { ...lifeRules, vehicles: [...lifeRules.vehicles, lifeRules.vehicles[0]] },
    ],
    [
      'two markets for one zone',
      { ...lifeRules, markets: [lifeRules.markets[0], lifeRules.markets[0]] },
    ],
    [
      'an inverted lateral range',
      {
        ...lifeRules,
        profiles: lifeRules.profiles.map((p) => ({ ...p, lateral: { minM: 7, maxM: 6 } })),
      },
    ],
    [
      'an inverted count range',
      {
        ...lifeRules,
        profiles: lifeRules.profiles.map((p) => ({ ...p, count: { min: 3, max: 2 } })),
      },
    ],
    [
      'a person standing on the asphalt',
      {
        ...lifeRules,
        profiles: lifeRules.profiles.map((p) => ({ ...p, lateral: { minM: 3, maxM: 6 } })),
      },
    ],
    [
      'a vehicle wider than its lane',
      { ...lifeRules, vehicles: lifeRules.vehicles.map((v) => ({ ...v, halfWidthM: 1.6 })) },
    ],
    ['an unknown field', { ...lifeRules, extra: 1 }],
  ])('rejects %s', (_name, raw) => {
    expect(() => parseLifeRules(raw)).toThrow();
  });
});

describe('isMarketDay', () => {
  const market = { zoneId: 'cho', everyDays: 3, firstDay: 1 };
  it('starts on the first day and repeats on the interval', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((day) => isMarketDay(market, day))).toEqual([
      false,
      true,
      false,
      false,
      true,
      false,
      false,
      true,
    ]);
  });
  it('rejects a day that is not a non-negative integer', () => {
    expect(() => isMarketDay(market, -1)).toThrow(RangeError);
    expect(() => isMarketDay(market, 1.5)).toThrow(RangeError);
  });
});

describe('lifeDensity', () => {
  it('uses the place weights at their best hour', () => {
    expect(lifeDensity(profile(), scene())).toBeCloseTo(0.2);
    expect(lifeDensity(profile(), scene({ village: 1 }))).toBeCloseTo(0.8);
    expect(lifeDensity(profile(), scene({ village: 0.5 }))).toBeCloseTo(0.5);
  });

  it('is quieter outside the 6:00–9:00 morning rush', () => {
    expect(lifeDensity(profile(), scene({ clockMin: 12 * 60 }))).toBeCloseTo(0.2 * 0.7);
    expect(lifeDensity(profile(), scene({ clockMin: 6 * 60 }))).toBeCloseTo(0.2);
    expect(lifeDensity(profile(), scene({ clockMin: 9 * 60 }))).toBeCloseTo(0.2 * 0.7);
  });

  it('is empty outside the hours and fades in over 30 minutes', () => {
    for (const clockMin of [0, 3 * 60, 5 * 60, 18 * 60, 22 * 60]) {
      expect(lifeDensity(profile(), scene({ clockMin })), String(clockMin)).toBe(0);
    }
    expect(lifeDensity(profile(), scene({ clockMin: 5 * 60 + 15 }))).toBeCloseTo(0.2 * 0.7 * 0.5);
    expect(lifeDensity(profile(), scene({ clockMin: 17 * 60 + 45 }))).toBeCloseTo(0.2 * 0.7 * 0.5);
  });

  it('follows rain, season and market day', () => {
    expect(lifeDensity(profile(), scene({ raining: true }))).toBeCloseTo(0.2 * 0.25);
    expect(lifeDensity(profile(), scene({ season: 'nuoc-do' }))).toBeCloseTo(0.1);
    expect(
      lifeDensity(
        profile({ place: { village: 0.4, country: 0 } }),
        scene({ village: 1, market: true }),
      ),
    ).toBeCloseTo(0.6);
    // A market in town does not fill the empty road between villages.
    expect(lifeDensity(profile(), scene({ village: 0, market: true }))).toBeCloseTo(0.2);
  });

  it('repeats every day and always stays within 0–1', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...lifeRules.profiles),
        fc.record({
          village: fc.double({ min: 0, max: 1, noNaN: true }),
          clockMin: fc.double({ min: 0, max: DAY, noNaN: true, maxExcluded: true }),
          raining: fc.boolean(),
          season: fc.constantFrom('hoa-dao' as const, 'nuoc-do' as const, 'hoa-cai' as const),
          market: fc.boolean(),
        }),
        (p, s) => {
          const density = lifeDensity(p, s);
          expect(density).toBeGreaterThanOrEqual(0);
          expect(density).toBeLessThanOrEqual(1);
          expect(lifeDensity(p, { ...s, clockMin: s.clockMin + 3 * DAY })).toBeCloseTo(density, 6);
          expect(lifeDensity(p, { ...s, raining: true })).toBeLessThanOrEqual(
            lifeDensity(p, { ...s, raining: false }),
          );
        },
      ),
    );
  });

  it('rejects broken scenes', () => {
    expect(() => lifeDensity(profile(), scene({ village: 1.1 }))).toThrow(RangeError);
    expect(() => lifeDensity(profile(), scene({ clockMin: NaN }))).toThrow(RangeError);
  });
});

describe('trafficDensity', () => {
  it('is highest in a dry town morning, lower on the open road, in rain and at night', () => {
    const town = trafficDensity(scene({ village: 1 }));
    const open = trafficDensity(scene());
    expect(town).toBeGreaterThan(open);
    expect(open).toBeGreaterThan(trafficDensity(scene({ raining: true })));
    expect(open).toBeGreaterThan(trafficDensity(scene({ clockMin: 23 * 60 })) * 2);
    expect(trafficDensity(scene({ village: 1, market: true }))).toBeGreaterThanOrEqual(town);
  });
  it('never dies out completely and never exceeds 1', () => {
    for (let clockMin = 0; clockMin < DAY; clockMin += 15) {
      for (const village of [0, 0.5, 1]) {
        for (const raining of [false, true]) {
          const density = trafficDensity(scene({ clockMin, village, raining, market: true }));
          expect(density).toBeGreaterThan(0);
          expect(density).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});
