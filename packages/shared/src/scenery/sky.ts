import type { Weather } from '../events/schema.ts';

export const RAIN_DROPS = 2500;

export interface SkyState {
  dayFactor: number;
  sunElevationRad: number;
  sunAzimuthRad: number;
  skyColor: string;
  horizonColor: string;
  fogColor: string;
  sunIntensity: number;
  ambientIntensity: number;
  starsOpacity: number;
}

export interface WeatherVisual {
  rainDrops: number;
  fogNear: number;
  fogFar: number;
}

export function skyAt(clockMin: number): SkyState {
  const m = ((clockMin % 1440) + 1440) % 1440;
  const sunElevationRad = Math.sin((Math.PI * (m - 360)) / 720) * ((70 * Math.PI) / 180);
  const t = Math.max(0, Math.min(1, (sunElevationRad + 0.1) / 0.25));
  const dayFactor = t * t * (3 - 2 * t);
  const night = 0x0b1530;
  const day = 0x8ec9ec;
  const dawn = 0xf2a65a;
  const skyColor = mixColor(night, day, dayFactor);
  // Piecewise linear RGB: night at -0.15 rad, orange at 0, day at +0.15.
  const horizonColor =
    sunElevationRad < 0
      ? mixColor(night, dawn, Math.max(0, 1 + sunElevationRad / 0.15))
      : mixColor(dawn, day, Math.min(1, sunElevationRad / 0.15));
  return {
    dayFactor,
    sunElevationRad,
    // Compass convention: north = 0, east = π/2, south = π, west = 3π/2.
    sunAzimuthRad: (m / 1440) * 2 * Math.PI,
    skyColor,
    horizonColor,
    fogColor: horizonColor,
    sunIntensity: 1.5 * dayFactor,
    ambientIntensity: 0.35 + 1.65 * dayFactor,
    starsOpacity: 1 - dayFactor,
  };
}

export function weatherVisual(weather: Weather, dayFactor: number): WeatherVisual {
  // Visibility depends on weather; dayFactor only affects lighting in skyAt.
  void dayFactor;
  return {
    rainDrops: weather.raining ? RAIN_DROPS : 0,
    fogNear: weather.fog ? 40 : weather.raining ? 300 : 700,
    fogFar: weather.fog ? 260 : weather.raining ? 900 : 1500,
  };
}

function mixColor(from: number, to: number, t: number): string {
  let result = '#';
  for (const shift of [16, 8, 0]) {
    const a = (from >>> shift) & 0xff;
    const b = (to >>> shift) & 0xff;
    result += Math.round(a + (b - a) * t)
      .toString(16)
      .padStart(2, '0');
  }
  return result;
}
