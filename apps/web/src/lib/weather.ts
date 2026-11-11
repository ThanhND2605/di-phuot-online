import { parseForecast } from '@phuot/shared';
import type { Forecast } from '@phuot/shared';

export async function fetchWeather(): Promise<Forecast | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(
      'https://api.open-meteo.com/v1/forecast?latitude=23.05&longitude=105.25&hourly=precipitation,weather_code&timezone=Asia%2FBangkok&forecast_days=3',
      { signal: controller.signal },
    );
    if (!response.ok) return null;
    return parseForecast(await response.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
