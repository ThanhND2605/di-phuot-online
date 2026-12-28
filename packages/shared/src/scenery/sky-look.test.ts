import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mixSkyLook, overcastLook, SKY_LOOK_KEYS, skyLookAt } from './sky-look.ts';
import type { SkyLook } from './sky-look.ts';

const COLORS = [
  'topColor',
  'midColor',
  'horizonColor',
  'hazeColor',
  'sunColor',
  'ambientColor',
] as const;
const NUMBERS = ['sunIntensity', 'ambientIntensity', 'night'] as const;

const channels = (hex: string) =>
  [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
const brightness = (hex: string) => channels(hex).reduce((sum, value) => sum + value, 0);

function withoutHour(key: SkyLook & { hour: number }): SkyLook {
  const { hour, ...look } = key;
  void hour;
  return look;
}

describe('skyLookAt', () => {
  it('lists the hours in order over exactly one day that starts and ends alike', () => {
    const hours = SKY_LOOK_KEYS.map((key) => key.hour);
    expect(hours).toEqual([...hours].sort((a, b) => a - b));
    expect(new Set(hours).size).toBe(hours.length);
    expect([hours[0], hours.at(-1)]).toEqual([0, 24]);
    expect(withoutHour(SKY_LOOK_KEYS[0]!)).toEqual(withoutHour(SKY_LOOK_KEYS.at(-1)!));
  });

  // The colours the user approved on the drawing; a change here needs a new approval.
  it.each([
    [6.2, { topColor: '#4356a0', midColor: '#ec9aa6', horizonColor: '#ffdd9c', night: 0.2 }],
    [12, { topColor: '#2b89d3', midColor: '#86cdf0', horizonColor: '#e8f6ef', night: 0 }],
    [17.7, { topColor: '#54458e', midColor: '#ee826b', horizonColor: '#ffc75e', night: 0.25 }],
    [21, { topColor: '#0c1234', midColor: '#1b2859', horizonColor: '#3c5490', night: 1 }],
  ])('shows the approved colours at hour %s', (hour, expected) => {
    const look = skyLookAt(hour * 60);
    expect(look).toMatchObject({ ...expected, night: expect.closeTo(expected.night, 6) });
  });

  it.each(SKY_LOOK_KEYS.slice(0, -1))('meets its own key at hour $hour', (key) => {
    const look = skyLookAt(key.hour * 60);
    for (const field of COLORS) expect(look[field]).toBe(key[field]);
    for (const field of NUMBERS) expect(look[field]).toBeCloseTo(key[field], 6);
  });

  it('mixes the written colour numbers halfway between two keys', () => {
    // 12 h to 16 h: #2b89d3 → #3f86c4 and #9bc4d8 → #b0b9c6; halves round up.
    expect(skyLookAt(14 * 60).topColor).toBe('#3588cc');
    expect(skyLookAt(14 * 60).hazeColor).toBe('#a6bfcf');
    expect(skyLookAt(14 * 60).ambientIntensity).toBeCloseTo(2.25, 6);
  });

  it('paints dusk differently from dawn', () => {
    expect(skyLookAt(17.7 * 60).midColor).not.toBe(skyLookAt(6.3 * 60).midColor);
  });

  it('never jumps: every minute moves each channel and each light only a little', () => {
    for (let minute = 0; minute < 1440; minute++) {
      const now = skyLookAt(minute);
      const next = skyLookAt(minute + 1);
      for (const field of COLORS) {
        const [a, b] = [channels(now[field]), channels(next[field])];
        for (let i = 0; i < 3; i++) expect(Math.abs(a[i]! - b[i]!)).toBeLessThanOrEqual(5);
      }
      expect(Math.abs(now.sunIntensity - next.sunIntensity)).toBeLessThanOrEqual(0.02);
      expect(Math.abs(now.ambientIntensity - next.ambientIntensity)).toBeLessThanOrEqual(0.02);
      expect(Math.abs(now.night - next.night)).toBeLessThanOrEqual(0.012);
    }
  });

  it('repeats every day, also before midnight and between minutes', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 143999 }).map((value) => value / 100),
        fc.integer({ min: -50, max: 50 }),
        (minute, days) => {
          const first = skyLookAt(minute);
          const other = skyLookAt(minute + days * 1440);
          for (const field of NUMBERS) expect(other[field]).toBeCloseTo(first[field], 6);
          expect(first.night).toBeGreaterThanOrEqual(0);
          expect(first.night).toBeLessThanOrEqual(1);
          for (const field of COLORS) expect(first[field]).toMatch(/^#[0-9a-f]{6}$/);
        },
      ),
    );
  });
});

describe('overcastLook', () => {
  const noon = skyLookAt(720);
  const midnight = skyLookAt(0);

  it.each(['rain', 'fog'] as const)('leaves a clear sky alone without %s', (kind) => {
    expect(overcastLook(noon, kind, 0)).toEqual(noon);
    expect(overcastLook(noon, kind, -1)).toEqual(noon);
  });

  it.each(['rain', 'fog'] as const)('flattens the sky and dims the sun under %s', (kind) => {
    const look = overcastLook(noon, kind, 1);
    const contrast = (sky: SkyLook) => brightness(sky.horizonColor) - brightness(sky.topColor);
    expect(contrast(look)).toBeLessThan(contrast(noon) / 1.4);
    expect(look.sunIntensity).toBeLessThan(noon.sunIntensity / 2);
    expect(look.ambientIntensity).toBeCloseTo(noon.ambientIntensity, 6);
  });

  it('keeps a rainy night dark and a rainy noon light', () => {
    const day = overcastLook(noon, 'rain', 1);
    const night = overcastLook(midnight, 'rain', 1);
    expect(brightness(night.horizonColor)).toBeLessThan(brightness(day.horizonColor) / 2);
    expect(night.night).toBe(1);
    expect(day.night).toBe(0);
  });

  it('closes in step by step', () => {
    const half = overcastLook(noon, 'rain', 0.5);
    expect(half).toEqual(mixSkyLook(noon, overcastLook(noon, 'rain', 1), 0.5));
    expect(overcastLook(noon, 'rain', 3)).toEqual(overcastLook(noon, 'rain', 1));
  });
});
