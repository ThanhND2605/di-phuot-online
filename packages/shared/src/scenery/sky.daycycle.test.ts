import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SKY_KEYFRAMES, SUN_MAX_ELEVATION_DEG, skyAt } from './sky.ts';

const colorFields = ['skyColor', 'horizonColor', 'sunColor', 'fogColor'] as const;
const unitFields = ['dayFactor', 'starsOpacity', 'sunDiscOpacity', 'shadowStrength'] as const;
const numericFields = [
  ...unitFields,
  'sunElevationRad',
  'sunAzimuthRad',
  'sunIntensity',
  'ambientIntensity',
] as const;

function expectColorStep(from: string, to: string, limit: number) {
  expect(from).toMatch(/^#[0-9a-f]{6}$/);
  expect(to).toMatch(/^#[0-9a-f]{6}$/);
  for (const offset of [1, 3, 5]) {
    const first = Number.parseInt(from.slice(offset, offset + 2), 16);
    const second = Number.parseInt(to.slice(offset, offset + 2), 16);
    expect(Math.abs(second - first)).toBeLessThanOrEqual(limit);
  }
}

describe('smooth sky daycycle acceptance', () => {
  it('exports the 50 degree peak and the six ordered elevation keyframes', () => {
    expect(SUN_MAX_ELEVATION_DEG).toBe(50);
    expect(SKY_KEYFRAMES).toEqual([
      {
        elevationDeg: -12,
        skyColor: '#0b1530',
        horizonColor: '#1a2647',
        sunColor: '#ff8a3d',
        sunIntensity: 0,
        ambientIntensity: 0.35,
      },
      {
        elevationDeg: -6,
        skyColor: '#2a3d6b',
        horizonColor: '#6b5a7a',
        sunColor: '#ff8a3d',
        sunIntensity: 0,
        ambientIntensity: 0.6,
      },
      {
        elevationDeg: 0,
        skyColor: '#6f9fcf',
        horizonColor: '#f2a65a',
        sunColor: '#ff9a4d',
        sunIntensity: 0.4,
        ambientIntensity: 1,
      },
      {
        elevationDeg: 8,
        skyColor: '#86bfe6',
        horizonColor: '#f6c98a',
        sunColor: '#ffc985',
        sunIntensity: 1,
        ambientIntensity: 1.5,
      },
      {
        elevationDeg: 20,
        skyColor: '#8ec9ec',
        horizonColor: '#cfe6f0',
        sunColor: '#fff1d6',
        sunIntensity: 1.4,
        ambientIntensity: 1.85,
      },
      {
        elevationDeg: 40,
        skyColor: '#7fc0ec',
        horizonColor: '#d7e9ed',
        sunColor: '#ffffff',
        sunIntensity: 1.6,
        ambientIntensity: 2,
      },
    ]);
  });

  it('clamps to the last keyframe at noon with a fully visible sun and shadows', () => {
    const sky = skyAt(720);
    expect(sky.sunElevationRad).toBeCloseTo((50 * Math.PI) / 180, 9);
    expect(sky).toMatchObject({
      dayFactor: 1,
      starsOpacity: 0,
      sunDiscOpacity: 1,
      shadowStrength: 1,
      skyColor: '#7fc0ec',
      horizonColor: '#d7e9ed',
      fogColor: '#d7e9ed',
      sunColor: '#ffffff',
      sunIntensity: 1.6,
      ambientIntensity: 2,
    });
  });

  it.each([0, 1440 * 3])('clamps to the first keyframe at midnight minute %s', (minute) => {
    const sky = skyAt(minute);
    expect(sky.sunElevationRad).toBeCloseTo((-50 * Math.PI) / 180, 9);
    expect(sky).toMatchObject({
      dayFactor: 0,
      starsOpacity: 1,
      sunDiscOpacity: 0,
      shadowStrength: 0,
      skyColor: '#0b1530',
      horizonColor: '#1a2647',
      fogColor: '#1a2647',
      sunColor: '#ff8a3d',
      sunIntensity: 0,
      ambientIntensity: 0.35,
    });
  });

  it.each([360, 1080])('has warm horizon light and a half visible sun at minute %s', (minute) => {
    const sky = skyAt(minute);
    expect(sky.sunElevationRad).toBeCloseTo(0, 9);
    expect(sky).toMatchObject({
      skyColor: '#6f9fcf',
      horizonColor: '#f2a65a',
      fogColor: '#f2a65a',
      sunColor: '#ff9a4d',
      starsOpacity: 0,
      shadowStrength: 0,
    });
    expect(sky.sunIntensity).toBeCloseTo(0.4, 9);
    expect(sky.ambientIntensity).toBeCloseTo(1, 9);
    // At elevation zero the daylight ramp is 60% through its input interval.
    expect(sky.dayFactor).toBeCloseTo(0.648, 9);
    expect(sky.sunDiscOpacity).toBeCloseTo(0.5, 9);
  });

  it('interpolates colors with rounded RGB channels and light at elevation four degrees', () => {
    // Invert the morning elevation curve to sample halfway between 0 and 8 degrees.
    const minute = 360 + (720 / Math.PI) * Math.asin(4 / 50);
    const sky = skyAt(minute);
    expect(sky.sunElevationRad).toBeCloseTo((4 * Math.PI) / 180, 9);
    // The red and blue midpoint channels end in .5, so Math.round rounds them up.
    expect(sky.skyColor).toBe('#7bafdb');
    expect(sky.sunIntensity).toBeCloseTo(0.7, 9);
    expect(sky.ambientIntensity).toBeCloseTo(1.25, 9);
  });

  it.each([
    { minute: 500, below: true },
    { minute: 940, below: true },
    { minute: 540, below: false },
    { minute: 900, below: false },
  ])('keeps the sun on the expected side of 30 degrees at minute $minute', ({ minute, below }) => {
    const elevation = (skyAt(minute).sunElevationRad * 180) / Math.PI;
    if (below) expect(elevation).toBeLessThan(30);
    else expect(elevation).toBeGreaterThan(30);
  });

  it.each([
    { field: 'sunIntensity', limit: 0.02 },
    { field: 'ambientIntensity', limit: 0.03 },
    { field: 'dayFactor', limit: 0.03 },
    { field: 'starsOpacity', limit: 0.05 },
    { field: 'shadowStrength', limit: 0.05 },
    { field: 'sunDiscOpacity', limit: 0.2 },
  ] as const)('changes $field smoothly across every one minute window', ({ field, limit }) => {
    for (let minute = 0; minute <= 1440; minute += 0.5) {
      expect(Math.abs(skyAt(minute + 1)[field] - skyAt(minute)[field])).toBeLessThanOrEqual(limit);
    }
  });

  it.each(colorFields)('changes each RGB channel of %s by at most five per minute', (field) => {
    for (let minute = 0; minute <= 1440; minute += 0.5) {
      expectColorStep(skyAt(minute)[field], skyAt(minute + 1)[field], 5);
    }
  });

  it.each([
    { label: 'morning', start: 0, end: 720, rising: true },
    { label: 'evening', start: 720, end: 1440, rising: false },
  ])(
    'spends at least sixty game minutes crossing twilight in the $label',
    ({ start, end, rising }) => {
      let before: number | undefined;
      let after: number | undefined;
      for (let minute = start; minute <= end; minute++) {
        const factor = skyAt(minute).dayFactor;
        if (rising ? factor < 0.05 : factor > 0.95) before = minute;
        if (after === undefined && (rising ? factor > 0.95 : factor < 0.05)) after = minute;
      }
      if (before === undefined) throw new Error('Twilight starting threshold was never reached');
      if (after === undefined) throw new Error('Twilight ending threshold was never reached');
      expect(after - before).toBeGreaterThanOrEqual(60);
    },
  );

  it('shows at least sixty distinct morning sky colors from 04:30 through 10:00', () => {
    const colors = new Set<string>();
    for (let minute = 270; minute <= 600; minute++) colors.add(skyAt(minute).skyColor);
    expect(colors.size).toBeGreaterThanOrEqual(60);
  });

  it('returns bounded lighting, normalized colors and horizon colored fog throughout the day', () => {
    for (let minute = 0; minute <= 1440; minute += 0.5) {
      const sky = skyAt(minute);
      for (const field of unitFields) {
        expect(sky[field]).toBeGreaterThanOrEqual(0);
        expect(sky[field]).toBeLessThanOrEqual(1);
      }
      expect(sky.sunIntensity).toBeGreaterThanOrEqual(0);
      expect(sky.sunIntensity).toBeLessThanOrEqual(1.6);
      expect(sky.ambientIntensity).toBeGreaterThanOrEqual(0.35);
      expect(sky.ambientIntensity).toBeLessThanOrEqual(2);
      for (const field of colorFields) expect(sky[field]).toMatch(/^#[0-9a-f]{6}$/);
      expect(sky.fogColor).toBe(sky.horizonColor);
      expect(sky.sunAzimuthRad).toBeCloseTo(((minute % 1440) / 1440) * 2 * Math.PI, 9);
    }
  });

  it('repeats every field over arbitrary days, negative times and fractional minutes', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -143999, max: 143999 }).map((value) => value / 100),
        fc.integer({ min: -1000, max: 1000 }),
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

  it('has matching elevation, colors and lighting at equal distances from noon', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 72000 }).map((value) => value / 100),
        (distance) => {
          const morning = skyAt(720 - distance);
          const evening = skyAt(720 + distance);
          // Azimuth follows the compass and must differ between morning and evening.
          for (const field of numericFields) {
            if (field !== 'sunAzimuthRad') expect(evening[field]).toBeCloseTo(morning[field], 9);
          }
          for (const field of colorFields) expect(evening[field]).toBe(morning[field]);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// Pins the fade edges from the spec; the continuity bounds alone accept shifted edges.
describe('skyAt fade edges', () => {
  const minuteAt = (elevationDeg: number) =>
    360 + (720 / Math.PI) * Math.asin(elevationDeg / SUN_MAX_ELEVATION_DEG);
  it.each([
    { elevationDeg: -12, stars: 1, disc: 0, shadow: 0 },
    { elevationDeg: -8, stars: 0.5, disc: 0, shadow: 0 },
    { elevationDeg: -4, stars: 0, disc: 0, shadow: 0 },
    { elevationDeg: -1, stars: 0, disc: 0, shadow: 0 },
    { elevationDeg: 1, stars: 0, disc: 1, shadow: 0 },
    { elevationDeg: 2, stars: 0, disc: 1, shadow: 0 },
    { elevationDeg: 6, stars: 0, disc: 1, shadow: 0.5 },
    { elevationDeg: 10, stars: 0, disc: 1, shadow: 1 },
  ])('has stars, sun disc and shadow fades at $elevationDeg degrees', (row) => {
    const sky = skyAt(minuteAt(row.elevationDeg));
    expect(sky.starsOpacity).toBeCloseTo(row.stars, 6);
    expect(sky.sunDiscOpacity).toBeCloseTo(row.disc, 6);
    expect(sky.shadowStrength).toBeCloseTo(row.shadow, 6);
  });
});
