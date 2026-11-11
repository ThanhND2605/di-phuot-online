import type { Forecast, Weather } from './schema.ts';

export function seededWeather(
  seed: number,
  clockMin: number,
  distM: number,
  fogZoneCenterM: number,
): Weather {
  void [seed, clockMin, distM, fogZoneCenterM];
  throw new Error('Not implemented: seededWeather');
}

export function forecastWeather(forecast: Forecast, clockMin: number): Weather | undefined {
  void [forecast, clockMin];
  throw new Error('Not implemented: forecastWeather');
}
