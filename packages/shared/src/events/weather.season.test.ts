import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SeasonParams } from '../season/season.ts';
import { nextRandom } from '../sim/bike.ts';
import { seededWeather } from './weather.ts';

const seed = 20261111;
const centerM = 100_000;
const samples = 2000;
const uint32 = fc.integer({ min: 0, max: 0xffffffff });
const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });
const weatherInput = fc.record({
  seed: uint32,
  clockMin: finite(-10_000_000, 10_000_000),
  distM: finite(-1_000_000, 1_000_000),
  centerM: finite(-1_000_000, 1_000_000),
});
const options = { seed, numRuns: 1000 };

describe('T21-S2a seasonal seeded weather', () => {
  it('keeps legacy weather when season is omitted, undefined or neutral (property)', () => {
    fc.assert(
      fc.property(weatherInput, ({ seed, clockMin, distM, centerM }) => {
        const legacy = seededWeather(seed, clockMin, distM, centerM);
        expect(seededWeather(seed, clockMin, distM, centerM, undefined)).toEqual(legacy);
        expect(
          seededWeather(seed, clockMin, distM, centerM, { rainChance: 0.25, fogMul: 1 }),
        ).toEqual(legacy);
      }),
      options,
    );
  });

  it.each([0, 1])('rainChance %s fixes rain across seeds and slots (property)', (rainChance) => {
    fc.assert(
      fc.property(uint32, fc.integer({ min: 0, max: 1_000_000 }), (seed, slot) => {
        expect(
          seededWeather(seed, slot * 120, centerM, centerM, { rainChance, fogMul: 1 }).raining,
        ).toBe(rainChance === 1);
      }),
      options,
    );
  });

  it('uses the existing rain and fog draws, salts and slots (property)', () => {
    fc.assert(
      fc.property(
        weatherInput,
        finite(0, 1),
        finite(1, 3),
        ({ seed, clockMin, distM, centerM }, rainChance, fogMul) => {
          // tại sao: dùng RNG công khai làm oracle để bắt việc đổi salt hoặc lấy thêm random.
          const slot = Math.floor(clockMin / 120);
          const rainDraw = nextRandom((seed ^ Math.imul(slot + 1, 0x85ebca6b)) >>> 0).value;
          const fogDraw = nextRandom((seed ^ Math.imul(slot + 1, 0xc2b2ae35)) >>> 0).value;
          const minute = ((clockMin % 1440) + 1440) % 1440;
          const morning = minute >= 300 && minute < 540;
          const near = Math.abs(distM - centerM) <= 8000;
          const baseFog = near ? (morning ? 0.7 : 0.15) : morning ? 0.1 : 0;
          expect(seededWeather(seed, clockMin, distM, centerM, { rainChance, fogMul })).toEqual({
            raining: rainDraw < rainChance,
            fog: fogDraw < Math.min(1, baseFog * fogMul),
          });
        },
      ),
      options,
    );
  });

  it('increasing rainChance and fogMul cannot remove rain or fog (property)', () => {
    fc.assert(
      fc.property(weatherInput, finite(0, 1), finite(0, 1), (input, a, b) => {
        const { seed, clockMin, distM, centerM } = input;
        const low = seededWeather(seed, clockMin, distM, centerM, {
          rainChance: Math.min(a, b),
          fogMul: 1,
        });
        const high = seededWeather(seed, clockMin, distM, centerM, {
          rainChance: Math.max(a, b),
          fogMul: 1.3,
        });
        expect(!low.raining || high.raining).toBe(true);
        expect(!low.fog || high.fog).toBe(true);
      }),
      options,
    );
  });

  it.each([
    { rainChance: 0.5, min: 0.45, max: 0.55 },
    { rainChance: 0.1, min: 0.07, max: 0.13 },
  ])(
    'rainChance $rainChance has the expected frequency over 2000 slots',
    ({ rainChance, min, max }) => {
      // tại sao: lấy từng slot hai giờ liên tiếp, không đếm nhiều lần cùng một draw.
      let rainy = 0;
      for (let slot = 0; slot < samples; slot += 1) {
        rainy += Number(
          seededWeather(seed, slot * 120, centerM, centerM, { rainChance, fogMul: 1 }).raining,
        );
      }
      expect(rainy / samples).toBeGreaterThanOrEqual(min);
      expect(rainy / samples).toBeLessThanOrEqual(max);
    },
  );

  it('fogMul 1.3 gives approximately 0.91 morning fog over 2000 days', () => {
    // tại sao: 06:00 mỗi ngày giữ xác suất nền 0.7, nhưng chuyển sang slot độc lập.
    let foggy = 0;
    for (let day = 0; day < samples; day += 1) {
      foggy += Number(
        seededWeather(seed, day * 1440 + 360, centerM, centerM, {
          rainChance: 0.25,
          fogMul: 1.3,
        }).fog,
      );
    }
    expect(foggy / samples).toBeGreaterThanOrEqual(0.88);
    expect(foggy / samples).toBeLessThanOrEqual(0.94);
  });

  it('caps morning fog probability at one for fogMul 3 (property)', () => {
    fc.assert(
      fc.property(uint32, fc.integer({ min: 0, max: 10_000 }), (seed, day) => {
        expect(
          seededWeather(seed, day * 1440 + 360, centerM, centerM, {
            rainChance: 0.25,
            fogMul: 3,
          }).fog,
        ).toBe(true);
      }),
      options,
    );
  });

  it.each([
    ...[-0.1, 1.1, NaN, Infinity, -Infinity].map((rainChance) => ({ rainChance, fogMul: 1 })),
    ...[0.9, 3.1, NaN, Infinity, -Infinity].map((fogMul) => ({ rainChance: 0.25, fogMul })),
  ] satisfies Pick<SeasonParams, 'rainChance' | 'fogMul'>[])(
    'rejects invalid season %j with RangeError',
    (season) => {
      expect(() => seededWeather(seed, 360, centerM, centerM, season)).toThrow(RangeError);
    },
  );
});
