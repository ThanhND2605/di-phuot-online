import { nextRandom } from '../sim/bike.ts';
import { requireRange } from '../sim/validate.ts';
import type { SeasonParams } from '../season/season.ts';
import type { Forecast, Weather } from './schema.ts';

// tại sao: hai salt tách mưa và sương để chúng không dùng chung kết quả ngẫu nhiên.
const RAIN_SEED_SALT = 0x85ebca6b;
const FOG_SEED_SALT = 0xc2b2ae35;
// tại sao: hợp đồng giữ thời tiết theo khung hai giờ game, độc lập với số lần gọi.
const WEATHER_SLOT_MIN = 120;
// tại sao: vùng đèo và sáng sớm có xác suất sương cao hơn các nơi, thời điểm khác.
const FOG_ZONE_RADIUS_M = 8000;
const MORNING_START_MIN = 300;
const MORNING_END_MIN = 540;
const NEAR_MORNING_FOG_CHANCE = 0.7;
const NEAR_OTHER_FOG_CHANCE = 0.15;
const FAR_MORNING_FOG_CHANCE = 0.1;
// tại sao: kịch bản dành một phần tư số khung cho mưa; dự báo bỏ qua mưa dưới 0.3 mm.
const RAIN_CHANCE = 0.25;
const RAIN_THRESHOLD_MM = 0.3;
// tại sao: clockMin tích lũy qua nhiều ngày, còn sáng sớm lặp lại mỗi ngày.
const MINUTES_PER_DAY = 1440;
const MINUTES_PER_HOUR = 60;
// tại sao: Open-Meteo dùng hai mã WMO riêng cho sương và sương đóng băng.
const FOG_CODES = new Set([45, 48]);

export function seededWeather(
  seed: number,
  clockMin: number,
  distM: number,
  fogZoneCenterM: number,
  season?: Pick<SeasonParams, 'rainChance' | 'fogMul'>,
): Weather {
  if (season !== undefined) {
    requireRange('rainChance', season.rainChance, 0, 1);
    requireRange('fogMul', season.fogMul, 1, 3);
  }
  const slot = Math.floor(clockMin / WEATHER_SLOT_MIN);
  const rain = nextRandom((seed ^ Math.imul(slot + 1, RAIN_SEED_SALT)) >>> 0);
  const fog = nextRandom((seed ^ Math.imul(slot + 1, FOG_SEED_SALT)) >>> 0);
  const minuteOfDay = ((clockMin % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const morning = minuteOfDay >= MORNING_START_MIN && minuteOfDay < MORNING_END_MIN;
  const near = Math.abs(distM - fogZoneCenterM) <= FOG_ZONE_RADIUS_M;
  const fogChance = near
    ? morning
      ? NEAR_MORNING_FOG_CHANCE
      : NEAR_OTHER_FOG_CHANCE
    : morning
      ? FAR_MORNING_FOG_CHANCE
      : 0;
  // tại sao: chỉ đổi ngưỡng để giữ nguyên draw, salt và kết quả cũ khi không truyền mùa.
  return {
    raining: rain.value < (season?.rainChance ?? RAIN_CHANCE),
    fog: fog.value < Math.min(1, fogChance * (season?.fogMul ?? 1)),
  };
}

export function forecastWeather(forecast: Forecast, clockMin: number): Weather | undefined {
  const hour = Math.floor(clockMin / MINUTES_PER_HOUR);
  const precipitation = forecast.hourly.precipitation[hour];
  const code = forecast.hourly.weather_code[hour];
  if (precipitation === undefined || code === undefined) return undefined;
  return { raining: precipitation >= RAIN_THRESHOLD_MM, fog: FOG_CODES.has(code) };
}
