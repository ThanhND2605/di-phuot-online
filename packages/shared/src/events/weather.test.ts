import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { nextRandom } from '../sim/bike.ts';
import { parseForecast } from './schema.ts';
import { forecastWeather, seededWeather } from './weather.ts';

const centerM = 100_000;

describe('seededWeather', () => {
  it('is deterministic across interleaved calls without sharing RNG state (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.integer({ min: 0, max: 10_000 }),
        (seed, clockMin) => {
          const first = seededWeather(seed, clockMin, centerM, centerM);
          seededWeather(seed ^ 123, clockMin + 120, 0, centerM);
          expect(seededWeather(seed, clockMin, centerM, centerM)).toEqual(first);
          expect(typeof first.raining).toBe('boolean');
          expect(typeof first.fog).toBe('boolean');
        },
      ),
      { seed: 20261111, numRuns: 100 },
    );
  });

  it('does not change inside the 06:00–08:00 slot', () => {
    // All times are in slot 3 and in the morning; position is fixed.
    const first = seededWeather(1, 360, centerM, centerM);
    expect(first).toEqual({ raining: true, fog: true });
    for (const clockMin of [361, 420, 479.999]) {
      expect(seededWeather(1, clockMin, centerM, centerM)).toEqual(first);
    }
  });

  it.each([
    { slot: 0, r: 0.6375652139540762, raining: false },
    { slot: 1, r: 0.353149828966707, raining: false },
    { slot: 3, r: 0.13952053571119905, raining: true },
  ])('pins seed 1 rain in slot $slot', ({ slot, r, raining }) => {
    // Reference: nextRandom((1 ^ imul(slot+1, 0x85ebca6b)) >>> 0); rain iff r < .25.
    expect(nextRandom((1 ^ Math.imul(slot + 1, 0x85ebca6b)) >>> 0).value).toBe(r);
    expect(r < 0.25).toBe(raining);
    expect(seededWeather(1, slot * 120, 0, centerM).raining).toBe(raining);
  });

  it('has no fog far away in the afternoon (property)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), (seed) => {
        // Far + not morning => pFog = 0, regardless of RNG.
        expect(seededWeather(seed, 15 * 60, centerM + 8001, centerM).fog).toBe(false);
      }),
      { seed: 20261111, numRuns: 100 },
    );
  });

  it.each([-8000, 0, 8000])('includes near-zone offset %s m on a seeded morning', (offsetM) => {
    // 05:00 => slot 2; seed 1 r2=.2613600946497172 < .7, but > .1 (far).
    const r2 = nextRandom((1 ^ Math.imul(3, 0xc2b2ae35)) >>> 0).value;
    expect(r2).toBe(0.2613600946497172);
    expect(seededWeather(1, 300, centerM + offsetM, centerM).fog).toBe(true);
  });
  it.each([-8000.001, 8000.001])('excludes near-zone offset %s m', (offsetM) => {
    expect(seededWeather(1, 300, centerM + offsetM, centerM).fog).toBe(false);
  });
  it.each([
    { seed: 1, time: 299.999, fog: false },
    { seed: 1, time: 300, fog: true },
    { seed: 2, time: 539.999, fog: true },
    { seed: 2, time: 540, fog: false },
    { seed: 1, time: 1740, fog: true },
  ])('handles the morning boundary at $time with seed $seed', ({ seed, time, fog }) => {
    // At 04:59/05:00, seed1 slot2 r2=.2613600946497172: .15 < r2 < .7.
    // At 08:59/09:00, seed2 slot4 r2=.4555067061446607: .15 < r2 < .7.
    // Day 1 05:00 = 1740 => slot14; seed1 r2 is checked against .7 below.
    const slot = Math.floor(time / 120);
    const r2 = nextRandom((seed ^ Math.imul(slot + 1, 0xc2b2ae35)) >>> 0).value;
    const morning = time % 1440 >= 300 && time % 1440 < 540;
    expect(r2 < (morning ? 0.7 : 0.15)).toBe(fog);
    expect(seededWeather(seed, time, centerM, centerM).fog).toBe(fog);
  });
  it('allows rare fog far away in the morning', () => {
    // Seed4 slot2 r2=.06481924816034734 < .1.
    expect(nextRandom((4 ^ Math.imul(3, 0xc2b2ae35)) >>> 0).value).toBe(0.06481924816034734);
    expect(seededWeather(4, 300, 0, centerM).fog).toBe(true);
  });
  it('allows near-zone fog outside the morning', () => {
    // Seed1 slot0 r2=.0203582551330328 < .15.
    expect(seededWeather(1, 0, centerM, centerM).fog).toBe(true);
  });
});

function forecast(precipitation: number[], weather_code: number[]) {
  return parseForecast({
    hourly: {
      time: precipitation.map(
        (_, i) => `2026-11-${11 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`,
      ),
      precipitation,
      weather_code,
    },
  });
}

describe('forecastWeather', () => {
  it('selects day 1 at 07:00 as index 31, including minute 59', () => {
    const precipitation = Array<number>(48).fill(0);
    const codes = Array<number>(48).fill(3);
    precipitation[31] = 0.3;
    codes[31] = 48;
    const data = forecast(precipitation, codes);
    // (24*60 + 7*60) / 60 = 31; 1919/60 floors to 31 as well.
    expect(forecastWeather(data, 1860)).toEqual({ raining: true, fog: true });
    expect(forecastWeather(data, 1919)).toEqual({ raining: true, fog: true });
    expect(forecastWeather(data, 1800)).toEqual({ raining: false, fog: false });
    expect(forecastWeather(data, 1920)).toEqual({ raining: false, fog: false });
  });
  it.each([
    { precipitation: 0.3, code: 45, raining: true, fog: true },
    { precipitation: 0.29, code: 48, raining: false, fog: true },
    { precipitation: 0.3, code: 3, raining: true, fog: false },
    { precipitation: 0.29, code: 3, raining: false, fog: false },
  ])(
    'maps precipitation $precipitation and code $code',
    ({ precipitation, code, raining, fog }) => {
      expect(forecastWeather(forecast([precipitation], [code]), 0)).toEqual({ raining, fog });
    },
  );
  it.each([-1, 120, 1440])('returns undefined outside two-hour coverage at %s min', (clockMin) => {
    expect(forecastWeather(forecast([0, 0.3], [3, 45]), clockMin)).toBeUndefined();
  });
  it('returns undefined for an empty forecast', () => {
    expect(forecastWeather(forecast([], []), 0)).toBeUndefined();
  });
  it('includes the last minute of the last forecast hour', () => {
    expect(forecastWeather(forecast([0, 0.3], [3, 45]), 119.999)).toEqual({
      raining: true,
      fog: true,
    });
  });
});
