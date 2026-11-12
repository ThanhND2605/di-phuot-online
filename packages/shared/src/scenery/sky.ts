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
  void clockMin;
  throw new Error('not implemented');
}

export function weatherVisual(weather: Weather, dayFactor: number): WeatherVisual {
  void weather;
  void dayFactor;
  throw new Error('not implemented');
}
