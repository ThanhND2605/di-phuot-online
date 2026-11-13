import type { Weather } from '../events/schema.ts';

export const RAIN_DROPS = 2500;

// A 50° peak keeps the sun in view and gives dawn/dusk a longer, readable transition.
export const SUN_MAX_ELEVATION_DEG = 50;

export interface SkyKeyframe {
  readonly elevationDeg: number;
  readonly skyColor: string;
  readonly horizonColor: string;
  readonly sunColor: string;
  readonly sunIntensity: number;
  readonly ambientIntensity: number;
}

export const SKY_KEYFRAMES = [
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
] as const satisfies readonly SkyKeyframe[];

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
  sunColor: string;
  sunDiscOpacity: number;
  shadowStrength: number;
}

export interface WeatherVisual {
  rainDrops: number;
  fogNear: number;
  fogFar: number;
}

export function skyAt(clockMin: number): SkyState {
  const m = ((clockMin % 1440) + 1440) % 1440;
  // Reflect evening onto morning to preserve symmetry and exact zero at both horizons.
  const morningMin = Math.min(m, 1440 - m);
  const elevationDeg = Math.sin((Math.PI * (morningMin - 360)) / 720) * SUN_MAX_ELEVATION_DEG;
  const sunElevationRad = (elevationDeg * Math.PI) / 180;
  let lower: SkyKeyframe = SKY_KEYFRAMES[0];
  let upper: SkyKeyframe = lower;
  for (const keyframe of SKY_KEYFRAMES) {
    upper = keyframe;
    if (elevationDeg <= keyframe.elevationDeg) break;
    lower = keyframe;
  }
  const t =
    lower === upper
      ? 0
      : (elevationDeg - lower.elevationDeg) / (upper.elevationDeg - lower.elevationDeg);
  const skyColor = mixColor(lower.skyColor, upper.skyColor, t);
  const horizonColor = mixColor(lower.horizonColor, upper.horizonColor, t);
  return {
    dayFactor: smoothstep(-12, 8, elevationDeg),
    sunElevationRad,
    // Compass convention: north = 0, east = π/2, south = π, west = 3π/2.
    sunAzimuthRad: (m / 1440) * 2 * Math.PI,
    skyColor,
    horizonColor,
    fogColor: horizonColor,
    sunIntensity: lerp(lower.sunIntensity, upper.sunIntensity, t),
    ambientIntensity: lerp(lower.ambientIntensity, upper.ambientIntensity, t),
    starsOpacity: 1 - smoothstep(-12, -4, elevationDeg),
    sunColor: mixColor(lower.sunColor, upper.sunColor, t),
    sunDiscOpacity: smoothstep(-1, 1, elevationDeg),
    // Fade below 10° because grazing light otherwise creates distracting, very long shadows.
    shadowStrength: smoothstep(2, 10, elevationDeg),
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

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function smoothstep(from: number, to: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function mixColor(from: string, to: string, t: number): string {
  const fromRgb = Number.parseInt(from.slice(1), 16);
  const toRgb = Number.parseInt(to.slice(1), 16);
  let result = '#';
  for (const shift of [16, 8, 0]) {
    const a = (fromRgb >>> shift) & 0xff;
    const b = (toRgb >>> shift) & 0xff;
    result += Math.round(lerp(a, b, t))
      .toString(16)
      .padStart(2, '0');
  }
  return result;
}
