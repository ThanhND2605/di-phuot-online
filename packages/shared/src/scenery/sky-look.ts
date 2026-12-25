/**
 * Painted look of the sky through the day, taken from the approved title drawing. `skyAt` keeps
 * the sun's path; this table only holds colours and light, and dawn is not a mirror of dusk.
 */
export interface SkyLook {
  /** Sky colours from the zenith down to the skyline. */
  topColor: string;
  midColor: string;
  horizonColor: string;
  /** Colour that distant hills fade into. */
  hazeColor: string;
  sunColor: string;
  sunIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  /** 0 by day, 1 at night: lamps, stars and the moon follow it. */
  night: number;
}

export interface SkyLookKey extends SkyLook {
  readonly hour: number;
}

const NIGHT: SkyLook = {
  topColor: '#0c1234',
  midColor: '#1b2859',
  horizonColor: '#3c5490',
  hazeColor: '#34447b',
  sunColor: '#9fb4ff',
  sunIntensity: 0.25,
  ambientColor: '#7e92dc',
  ambientIntensity: 1.55,
  night: 1,
};

/** The first and the last key are the same midnight. */
export const SKY_LOOK_KEYS: readonly SkyLookKey[] = [
  { hour: 0, ...NIGHT },
  { hour: 4.6, ...NIGHT },
  {
    hour: 5.4,
    topColor: '#2e3b80',
    midColor: '#b4718f',
    horizonColor: '#f2ae8c',
    hazeColor: '#8475a4',
    sunColor: '#ffb48c',
    sunIntensity: 0.8,
    ambientColor: '#d8c2e8',
    ambientIntensity: 2.1,
    night: 0.45,
  },
  {
    hour: 6.2,
    topColor: '#4356a0',
    midColor: '#ec9aa6',
    horizonColor: '#ffdd9c',
    hazeColor: '#c3a2c4',
    sunColor: '#ffcf96',
    sunIntensity: 1.5,
    ambientColor: '#ffeae2',
    ambientIntensity: 2.4,
    night: 0.2,
  },
  {
    hour: 8.5,
    topColor: '#3c94d4',
    midColor: '#a3daf0',
    horizonColor: '#fff0cf',
    hazeColor: '#a9c8da',
    sunColor: '#fff3d6',
    sunIntensity: 1.5,
    ambientColor: '#ffffff',
    ambientIntensity: 2.25,
    night: 0,
  },
  {
    hour: 12,
    topColor: '#2b89d3',
    midColor: '#86cdf0',
    horizonColor: '#e8f6ef',
    hazeColor: '#9bc4d8',
    sunColor: '#ffffff',
    sunIntensity: 1.55,
    ambientColor: '#ffffff',
    ambientIntensity: 2.3,
    night: 0,
  },
  {
    hour: 16,
    topColor: '#3f86c4',
    midColor: '#c2d8dc',
    horizonColor: '#ffe2ac',
    hazeColor: '#b0b9c6',
    sunColor: '#ffe9b8',
    sunIntensity: 1.55,
    ambientColor: '#fff6ea',
    ambientIntensity: 2.2,
    night: 0,
  },
  {
    hour: 17.7,
    topColor: '#54458e',
    midColor: '#ee826b',
    horizonColor: '#ffc75e',
    hazeColor: '#c88a9c',
    sunColor: '#ffb066',
    sunIntensity: 1.6,
    ambientColor: '#ffd9cc',
    ambientIntensity: 2.3,
    night: 0.25,
  },
  {
    hour: 19.2,
    topColor: '#192157',
    midColor: '#4a4387',
    horizonColor: '#c56d88',
    hazeColor: '#4f508b',
    sunColor: '#9fb4ff',
    sunIntensity: 0.3,
    ambientColor: '#9a9be0',
    ambientIntensity: 1.7,
    night: 0.9,
  },
  { hour: 21, ...NIGHT },
  { hour: 24, ...NIGHT },
];

/** Overcast skies lose the gradient; each kind has a day and a night version. */
const OVERCAST = {
  rain: {
    day: { top: '#6b7a96', mid: '#8f9db3', horizon: '#b7c0cc', haze: '#a4b0c0', sun: 0.3 },
    night: { top: '#121830', mid: '#1b2442', horizon: '#2b3758', haze: '#283454', sun: 0.3 },
  },
  fog: {
    day: { top: '#c3ced9', mid: '#d0d9e1', horizon: '#dfe4e7', haze: '#d6dde3', sun: 0.35 },
    night: { top: '#1d2644', mid: '#263153', horizon: '#33406a', haze: '#303c63', sun: 0.35 },
  },
} as const;

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

/** Mixes the numbers as written, like an SVG gradient; light-linear mixing would turn dusk grey. */
function mixHex(from: string, to: string, t: number): string {
  const a = Number.parseInt(from.slice(1), 16);
  const b = Number.parseInt(to.slice(1), 16);
  let result = '#';
  for (const shift of [16, 8, 0])
    result += Math.round(lerp((a >>> shift) & 0xff, (b >>> shift) & 0xff, t))
      .toString(16)
      .padStart(2, '0');
  return result;
}

export function mixSkyLook(from: SkyLook, to: SkyLook, t: number): SkyLook {
  return {
    topColor: mixHex(from.topColor, to.topColor, t),
    midColor: mixHex(from.midColor, to.midColor, t),
    horizonColor: mixHex(from.horizonColor, to.horizonColor, t),
    hazeColor: mixHex(from.hazeColor, to.hazeColor, t),
    sunColor: mixHex(from.sunColor, to.sunColor, t),
    sunIntensity: lerp(from.sunIntensity, to.sunIntensity, t),
    ambientColor: mixHex(from.ambientColor, to.ambientColor, t),
    ambientIntensity: lerp(from.ambientIntensity, to.ambientIntensity, t),
    night: lerp(from.night, to.night, t),
  };
}

export function skyLookAt(clockMin: number): SkyLook {
  const hour = (((clockMin % 1440) + 1440) % 1440) / 60;
  const next = SKY_LOOK_KEYS.findIndex((key) => key.hour > hour);
  const to = SKY_LOOK_KEYS[next]!;
  const from = SKY_LOOK_KEYS[next - 1]!;
  return mixSkyLook(from, to, (hour - from.hour) / (to.hour - from.hour));
}

/** Clouds over the look of the hour; `amount` goes from 0 (clear) to 1 (fully overcast). */
export function overcastLook(look: SkyLook, kind: keyof typeof OVERCAST, amount: number): SkyLook {
  const t = Math.max(0, Math.min(1, amount));
  const { day, night } = OVERCAST[kind];
  return mixSkyLook(
    look,
    {
      topColor: mixHex(day.top, night.top, look.night),
      midColor: mixHex(day.mid, night.mid, look.night),
      horizonColor: mixHex(day.horizon, night.horizon, look.night),
      hazeColor: mixHex(day.haze, night.haze, look.night),
      sunColor: mixHex(look.sunColor, '#dfe7f2', 0.7),
      sunIntensity: look.sunIntensity * day.sun,
      ambientColor: mixHex(look.ambientColor, '#dfe6f4', 0.6 * (1 - look.night)),
      ambientIntensity: look.ambientIntensity,
      night: look.night,
    },
    t,
  );
}
