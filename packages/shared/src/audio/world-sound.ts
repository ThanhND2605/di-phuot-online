import { z } from 'zod';
import { clamp } from '../math/clamp.ts';
import { requireRange } from '../sim/validate.ts';

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Must be a lowercase slug');

export const SoundZoneSchema = z
  .object({
    id: slug,
    kind: z.enum(['forest', 'village', 'pass']),
    segmentId: slug,
    fromM: z.number().finite().nonnegative(),
    toM: z.number().finite(),
    fadeM: z.number().finite().nonnegative(),
  })
  .strict()
  .refine((zone) => zone.toM > zone.fromM, {
    path: ['toM'],
    message: 'toM must be greater than fromM',
  });

export type SoundZone = z.infer<typeof SoundZoneSchema>;
export type SoundZoneKind = SoundZone['kind'];

const SoundZonesSchema = z.array(SoundZoneSchema).superRefine((zones, context) => {
  const ids = new Set<string>();
  for (const [index, zone] of zones.entries()) {
    if (ids.has(zone.id)) {
      context.addIssue({ code: 'custom', path: [index, 'id'], message: 'Duplicate sound zone id' });
    }
    ids.add(zone.id);
  }
});

export function parseSoundZones(raw: unknown): readonly SoundZone[] {
  return SoundZonesSchema.parse(raw);
}

export function zoneWeights(
  zones: readonly SoundZone[],
  segmentId: string,
  distM: number,
): { forest: number; village: number; pass: number } {
  requireRange('distM', distM, -Infinity);
  const weights = { forest: 0, village: 0, pass: 0 };
  for (const zone of zones) {
    if (zone.segmentId !== segmentId) continue;
    const outsideM = Math.max(zone.fromM - distM, distM - zone.toM, 0);
    const weight =
      outsideM === 0 ? 1 : zone.fadeM === 0 ? 0 : clamp(1 - outsideM / zone.fadeM, 0, 1);
    weights[zone.kind] = Math.max(weights[zone.kind], weight);
  }
  return weights;
}

export interface SoundScene {
  engineOn: boolean;
  speedMps: number;
  maxSpeedMps: number;
  throttle: number;
  brake: number;
  grade: number;
  surface: 'road' | 'shoulder' | 'offroad';
  raining: boolean;
  clockMin: number;
  riverDistM: number | null;
  zones: { forest: number; village: number; pass: number };
}

export interface WorldMix {
  engineGain: number;
  engineRpm: number;
  brake: number;
  gravel: number;
  wind: number;
  rain: number;
  cicada: number;
  river: number;
  rooster: number;
  cricket: number;
  khen: number;
}

const MINUTES_PER_DAY = 24 * 60;
const WINDOW_FADE_MIN = 30;
const WINDOWS = {
  cicada: { start: 6 * 60, end: 18 * 60 },
  rooster: { start: 4 * 60 + 30, end: 6 * 60 + 30 },
  cricket: { start: 18 * 60 + 30, end: 5 * 60 },
  khen: { start: 8 * 60, end: 21 * 60 },
} as const;
const ENGINE = { idleRpm: 0.15, speedRpm: 0.6, idleGain: 0.25, speedGain: 0.35, throttle: 0.25 };
const BRAKE_GAIN = 0.6;
const BRAKE_FULL_SPEED_MPS = 5;
const GRAVEL_FULL_SPEED_MPS = 8;
const GRAVEL_GAIN = { road: 0, shoulder: 0.5, offroad: 0.8 };
const WIND = { base: 0.05, speed: 0.45, descent: 0.2, fullGrade: 0.1, pass: 0.25, rain: 0.1 };
const RAIN_GAIN = 0.7;
const SPEED_MASK = 0.6;
const AMBIENT_GAIN = { cicada: 0.5, river: 0.6, rooster: 0.5, cricket: 0.4, khen: 0.35 };
const VILLAGE_CRICKET_MASK = 0.5;
const RIVER_FULL_M = 20;
const RIVER_RANGE_M = 200;

function windowWeight(minute: number, start: number, end: number): number {
  // Unwrap relative to the start so midnight needs no separate mixing path.
  const elapsed = (minute - start + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const duration = (end - start + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return clamp(Math.min(elapsed, duration - elapsed) / WINDOW_FADE_MIN, 0, 1);
}

export function worldMix(scene: SoundScene): WorldMix {
  requireRange('speedMps', scene.speedMps);
  requireRange('maxSpeedMps', scene.maxSpeedMps, Number.MIN_VALUE);
  requireRange('throttle', scene.throttle, 0, 1);
  requireRange('brake', scene.brake, 0, 1);
  requireRange('grade', scene.grade, -Infinity);
  requireRange('clockMin', scene.clockMin);
  if (scene.riverDistM !== null) requireRange('riverDistM', scene.riverDistM);
  requireRange('zones.forest', scene.zones.forest, 0, 1);
  requireRange('zones.village', scene.zones.village, 0, 1);
  requireRange('zones.pass', scene.zones.pass, 0, 1);

  const s = clamp(scene.speedMps / scene.maxSpeedMps, 0, 1);
  const minute = scene.clockMin % MINUTES_PER_DAY;
  const calm = 1 - SPEED_MASK * s;
  const { forest, village, pass } = scene.zones;
  // Clamp at the output boundary too: floating-point sums can exceed their theoretical bounds.
  return {
    engineGain: scene.engineOn
      ? clamp(ENGINE.idleGain + ENGINE.speedGain * s + ENGINE.throttle * scene.throttle, 0, 1)
      : 0,
    engineRpm: scene.engineOn
      ? clamp(ENGINE.idleRpm + ENGINE.speedRpm * s + ENGINE.throttle * scene.throttle, 0, 1)
      : 0,
    brake: clamp(
      BRAKE_GAIN * scene.brake * Math.min(1, scene.speedMps / BRAKE_FULL_SPEED_MPS),
      0,
      1,
    ),
    gravel: clamp(
      GRAVEL_GAIN[scene.surface] * Math.min(1, scene.speedMps / GRAVEL_FULL_SPEED_MPS),
      0,
      1,
    ),
    wind: clamp(
      WIND.base +
        WIND.speed * s * s +
        WIND.descent * s * clamp(-scene.grade / WIND.fullGrade, 0, 1) +
        WIND.pass * pass +
        (scene.raining ? WIND.rain : 0),
      0,
      1,
    ),
    rain: scene.raining ? RAIN_GAIN : 0,
    cicada: scene.raining
      ? 0
      : clamp(
          AMBIENT_GAIN.cicada *
            forest *
            windowWeight(minute, WINDOWS.cicada.start, WINDOWS.cicada.end) *
            calm,
          0,
          1,
        ),
    river:
      scene.riverDistM === null
        ? 0
        : clamp(
            AMBIENT_GAIN.river *
              clamp((RIVER_RANGE_M - scene.riverDistM) / (RIVER_RANGE_M - RIVER_FULL_M), 0, 1) *
              calm,
            0,
            1,
          ),
    rooster: clamp(
      AMBIENT_GAIN.rooster *
        village *
        windowWeight(minute, WINDOWS.rooster.start, WINDOWS.rooster.end) *
        calm,
      0,
      1,
    ),
    cricket: scene.raining
      ? 0
      : clamp(
          AMBIENT_GAIN.cricket *
            (1 - VILLAGE_CRICKET_MASK * village) *
            windowWeight(minute, WINDOWS.cricket.start, WINDOWS.cricket.end) *
            calm,
          0,
          1,
        ),
    khen: scene.raining
      ? 0
      : clamp(
          AMBIENT_GAIN.khen *
            village *
            windowWeight(minute, WINDOWS.khen.start, WINDOWS.khen.end) *
            calm,
          0,
          1,
        ),
  };
}

export const SOUND_EFFECTS = ['crash', 'horn', 'refuel', 'stamp', 'quest', 'photo'] as const;
export type SoundEffect = (typeof SOUND_EFFECTS)[number];

export function soundBus(effect: SoundEffect): 'world' | 'effects' {
  return effect === 'crash' ? 'world' : 'effects';
}

export const DEFAULT_SOUND_SETTINGS = { world: 0.7, effects: 0.8 };

function settingGain(raw: object, field: keyof typeof DEFAULT_SOUND_SETTINGS): number {
  try {
    const value: unknown = (raw as Record<string, unknown>)[field];
    return typeof value === 'number' && Number.isFinite(value)
      ? clamp(value, 0, 1)
      : DEFAULT_SOUND_SETTINGS[field];
  } catch {
    // An unreadable stored field must not prevent recovering the other setting.
    return DEFAULT_SOUND_SETTINGS[field];
  }
}

export function parseSoundSettings(raw: unknown): { world: number; effects: number } {
  try {
    if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
      return { world: settingGain(raw, 'world'), effects: settingGain(raw, 'effects') };
    }
  } catch {
    // Even a revoked proxy must allow audio settings to recover to defaults.
  }
  return { ...DEFAULT_SOUND_SETTINGS };
}
