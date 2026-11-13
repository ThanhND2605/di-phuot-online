import { describe, expect, it } from 'vitest';
import { RAIN_DROPS, weatherVisual } from './sky.ts';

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
