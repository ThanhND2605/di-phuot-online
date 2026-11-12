import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RAIN_DROPS, skyAt, weatherVisual } from './sky.ts';

const numericFields = [
  'dayFactor',
  'sunElevationRad',
  'sunAzimuthRad',
  'sunIntensity',
  'ambientIntensity',
  'starsOpacity',
] as const;
const colorFields = ['skyColor', 'horizonColor', 'fogColor'] as const;

describe('skyAt acceptance', () => {
  it('has full daylight and a 70 degree sun at noon', () => {
    const sky = skyAt(12 * 60);
    expect(Math.abs(sky.dayFactor - 1)).toBeLessThanOrEqual(1e-9);
    expect(sky.sunElevationRad).toBeCloseTo((70 * Math.PI) / 180, 9);
    expect(sky.starsOpacity).toBe(0);
    expect(sky.sunIntensity).toBe(1.5);
    expect(sky.ambientIntensity).toBe(2.0);
    expect(sky.skyColor).toBe('#8ec9ec');
  });

  it.each([0, 1440 * 3])(
    'has darkness, stars and ambient light at midnight minute %s',
    (minute) => {
      const sky = skyAt(minute);
      expect(sky.dayFactor).toBe(0);
      expect(sky.sunElevationRad).toBeLessThan(0);
      expect(sky.sunElevationRad).toBeCloseTo((-70 * Math.PI) / 180, 9);
      expect(sky.starsOpacity).toBe(1);
      expect(sky.sunIntensity).toBe(0);
      expect(sky.ambientIntensity).toBe(0.35);
      expect(sky.skyColor).toBe('#0b1530');
    },
  );

  it('has a sun on the horizon and orange horizon at 06:00', () => {
    const sky = skyAt(6 * 60);
    expect(sky.sunElevationRad).toBeCloseTo(0, 9);
    expect(sky.horizonColor).toBe('#f2a65a');
  });

  it('returns hex colors, bounded daylight and consistent lighting every five minutes', () => {
    for (let minute = 0; minute <= 1440; minute += 5) {
      const sky = skyAt(minute);
      for (const field of colorFields) expect(sky[field]).toMatch(/^#[0-9a-f]{6}$/);
      expect(sky.dayFactor).toBeGreaterThanOrEqual(0);
      expect(sky.dayFactor).toBeLessThanOrEqual(1);
      expect(sky.starsOpacity).toBeCloseTo(1 - sky.dayFactor, 9);
      expect(sky.sunIntensity).toBeCloseTo(1.5 * sky.dayFactor, 9);
      expect(sky.ambientIntensity).toBeCloseTo(0.35 + 1.65 * sky.dayFactor, 9);
    }
  });

  it('has nondecreasing daylight from 06:00 to noon and nonincreasing daylight until 18:00', () => {
    for (let minute = 360; minute < 1080; minute += 5) {
      const current = skyAt(minute).dayFactor;
      const next = skyAt(minute + 5).dayFactor;
      if (minute < 720) expect(next).toBeGreaterThanOrEqual(current);
      else expect(next).toBeLessThanOrEqual(current);
    }
  });

  it('repeats all sky fields every 1440 minutes across arbitrary days and fractional minutes', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 143999 }).map((value) => value / 100),
        fc.integer({ min: 1, max: 1000 }),
        (minute, days) => {
          const first = skyAt(minute);
          const later = skyAt(minute + days * 1440);
          for (const field of numericFields) expect(later[field]).toBeCloseTo(first[field], 8);
          for (const field of colorFields) expect(later[field]).toBe(first[field]);
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('weatherVisual acceptance', () => {
  it.each([
    {
      label: 'clear',
      weather: { raining: false, fog: false },
      expected: { rainDrops: 0, fogNear: 700, fogFar: 1500 },
    },
    {
      label: 'rain',
      weather: { raining: true, fog: false },
      expected: { rainDrops: 2500, fogNear: 300, fogFar: 900 },
    },
    {
      label: 'fog',
      weather: { raining: false, fog: true },
      expected: { rainDrops: 0, fogNear: 40, fogFar: 260 },
    },
    {
      label: 'rain and fog',
      weather: { raining: true, fog: true },
      expected: { rainDrops: 2500, fogNear: 40, fogFar: 260 },
    },
  ])(
    'returns exact rain and visibility values for $label during day and night',
    ({ weather, expected }) => {
      for (const dayFactor of [0, 0.5, 1]) {
        expect(weatherVisual(weather, dayFactor)).toEqual(expected);
      }
      expect(RAIN_DROPS).toBe(2500);
    },
  );
});
