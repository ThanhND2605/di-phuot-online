import { z } from 'zod';

export type SoundZoneKind = 'forest' | 'village' | 'pass';

export interface SoundZone {
  id: string;
  kind: SoundZoneKind;
  segmentId: string;
  fromM: number;
  toM: number;
  fadeM: number;
}

export const SoundZoneSchema = z.unknown().transform((): SoundZone => {
  throw new Error('not implemented');
});

export function parseSoundZones(raw: unknown): readonly SoundZone[] {
  void raw;
  throw new Error('not implemented');
}

export function zoneWeights(
  zones: readonly SoundZone[],
  segmentId: string,
  distM: number,
): { forest: number; village: number; pass: number } {
  void zones;
  void segmentId;
  void distM;
  throw new Error('not implemented');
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

export function worldMix(scene: SoundScene): WorldMix {
  void scene;
  throw new Error('not implemented');
}

export const SOUND_EFFECTS = ['crash', 'horn', 'refuel', 'stamp', 'quest', 'photo'] as const;
export type SoundEffect = (typeof SOUND_EFFECTS)[number];

export function soundBus(effect: SoundEffect): 'world' | 'effects' {
  void effect;
  throw new Error('not implemented');
}

export const DEFAULT_SOUND_SETTINGS = { world: 0.7, effects: 0.8 };

export function parseSoundSettings(raw: unknown): { world: number; effects: number } {
  void raw;
  throw new Error('not implemented');
}
