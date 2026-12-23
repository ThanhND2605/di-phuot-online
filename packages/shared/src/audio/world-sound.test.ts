import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ZodError } from 'zod';
import * as publicApi from '../index.ts';
import type { SoundScene, SoundZone, SoundZoneKind, WorldMix, SoundEffect } from '../index.ts';
import {
  SoundZoneSchema,
  parseSoundZones,
  zoneWeights,
  worldMix,
  SOUND_EFFECTS,
  soundBus,
  DEFAULT_SOUND_SETTINGS,
  parseSoundSettings,
} from './world-sound.ts';

const zone: SoundZone = {
  id: 'pine-forest',
  kind: 'forest',
  segmentId: 'road-1',
  fromM: 100,
  toM: 200,
  fadeM: 20,
};
const base: SoundScene = {
  engineOn: true,
  speedMps: 0,
  maxSpeedMps: 20,
  throttle: 0,
  brake: 0,
  grade: 0,
  surface: 'road',
  raining: false,
  clockMin: 720,
  riverDistM: null,
  zones: { forest: 0, village: 0, pass: 0 },
};
const channels = [
  'engineGain',
  'engineRpm',
  'brake',
  'gravel',
  'wind',
  'rain',
  'cicada',
  'river',
  'rooster',
  'cricket',
  'khen',
] as const satisfies readonly (keyof WorldMix)[];

function mix(patch: Partial<SoundScene> = {}): WorldMix {
  return worldMix({ ...base, ...patch });
}

function rangeError(run: () => unknown, field: string): void {
  expect(run).toThrow(RangeError);
  expect(run).toThrow(field);
}

function zodError(run: () => unknown, field?: string): void {
  expect(run).toThrow(ZodError);
  if (field !== undefined) expect(run).toThrow(field);
}

describe('world sound public contract (SPEC §8.1)', () => {
  it('exports runtime values from shared', () => {
    expect(publicApi.SoundZoneSchema).toBe(SoundZoneSchema);
    expect(publicApi.parseSoundZones).toBe(parseSoundZones);
    expect(publicApi.zoneWeights).toBe(zoneWeights);
    expect(publicApi.worldMix).toBe(worldMix);
    expect(publicApi.SOUND_EFFECTS).toBe(SOUND_EFFECTS);
    expect(publicApi.soundBus).toBe(soundBus);
    expect(publicApi.DEFAULT_SOUND_SETTINGS).toBe(DEFAULT_SOUND_SETTINGS);
    expect(publicApi.parseSoundSettings).toBe(parseSoundSettings);
  });
});

describe('SoundZoneSchema / parseSoundZones', () => {
  it.each(['forest', 'village', 'pass'] as const)(
    'accepts %s with slug ids and zero origin/fade',
    (kind: SoundZoneKind) => {
      const input = { ...zone, kind, fromM: 0, fadeM: 0 };
      expect(SoundZoneSchema.parse(input)).toEqual(input);
      expect(parseSoundZones([input])).toEqual([input]);
    },
  );

  it('accepts an empty list and distinct ids with identical geometry', () => {
    expect(parseSoundZones([])).toEqual([]);
    const input = [zone, { ...zone, id: 'pine-2' }];
    expect(parseSoundZones(input)).toEqual(input);
  });

  it('rejects duplicate ids even across kinds and segments', () => {
    zodError(() => parseSoundZones([zone, { ...zone, kind: 'pass', segmentId: 'road-2' }]));
  });

  it.each([
    ['toM', 100],
    ['toM', 99],
    ['fromM', -1],
    ['toM', -1],
    ['fadeM', -1],
    ['id', ''],
    ['id', 'Bad Slug'],
    ['id', '-bad'],
    ['id', 'bad_underscore'],
    ['segmentId', ''],
    ['segmentId', 'Road 1'],
    ['segmentId', 'road--1'],
    ['kind', 'river'],
  ] as const)('rejects %s=%j in both entry points', (field, value) => {
    const input = { ...zone, [field]: value };
    zodError(() => SoundZoneSchema.parse(input), field);
    zodError(() => parseSoundZones([input]), field);
  });

  it.each(['fromM', 'toM', 'fadeM'] as const)('requires finite numeric %s', (field) => {
    for (const value of [NaN, Infinity, -Infinity, '100', null, undefined]) {
      const input = { ...zone, [field]: value };
      zodError(() => SoundZoneSchema.parse(input), field);
      zodError(() => parseSoundZones([input]), field);
    }
  });

  it.each(Object.keys(zone))('requires %s', (field) => {
    const input: Record<string, unknown> = { ...zone };
    delete input[field];
    zodError(() => SoundZoneSchema.parse(input), field);
    zodError(() => parseSoundZones([input]), field);
  });

  it('rejects extra fields rather than stripping them', () => {
    zodError(() => SoundZoneSchema.parse({ ...zone, volume: 1 }), 'volume');
    zodError(() => parseSoundZones([{ ...zone, volume: 1 }]), 'volume');
  });

  it.each([null, {}, 'zones', 1, [null]].map((raw) => ({ raw })))(
    'rejects malformed list $raw',
    ({ raw }) => {
      zodError(() => parseSoundZones(raw));
    },
  );
});

describe('zoneWeights', () => {
  it.each([
    [0, 0],
    [79, 0],
    [80, 0],
    [90, 0.5],
    [100, 1],
    [150, 1],
    [200, 1],
    [210, 0.5],
    [220, 0],
    [221, 0],
  ])('weights forest at %s m as %s', (distM, expected) => {
    const result = zoneWeights([zone], 'road-1', distM);
    expect(result.forest).toBeCloseTo(expected, 10);
    expect(result.village).toBeCloseTo(0, 10);
    expect(result.pass).toBeCloseTo(0, 10);
  });

  it.each([
    [99.999, 0],
    [100, 1],
    [200, 1],
    [200.001, 0],
  ])('handles zero fade at %s', (distM, expected) => {
    expect(zoneWeights([{ ...zone, fadeM: 0 }], 'road-1', distM).forest).toBeCloseTo(expected, 10);
  });

  it('ignores other segments and handles an empty list', () => {
    expect(zoneWeights([zone], 'road-2', 150)).toEqual({ forest: 0, village: 0, pass: 0 });
    expect(zoneWeights([], 'road-1', 150)).toEqual({ forest: 0, village: 0, pass: 0 });
  });

  it('takes max within each kind, independently of order, while keeping other kinds', () => {
    const zones: readonly SoundZone[] = [
      zone,
      { ...zone, id: 'pine-2', fromM: 95, toM: 195 },
      { ...zone, id: 'village', kind: 'village', fromM: 90 },
      { ...zone, id: 'pass', kind: 'pass', fromM: 110 },
      { ...zone, id: 'other', segmentId: 'road-2', fromM: 0 },
    ];
    // At 90 m: forest max(0.5, 0.75), village 1, pass 0.
    for (const input of [zones, [...zones].reverse()]) {
      const weights = zoneWeights(input, 'road-1', 90);
      expect(weights.forest).toBeCloseTo(0.75, 10);
      expect(weights.village).toBeCloseTo(1, 10);
      expect(weights.pass).toBeCloseTo(0, 10);
    }
    expect(zoneWeights([zone, { ...zone, id: 'overlap' }], 'road-1', 150).forest).toBeCloseTo(
      1,
      10,
    );
  });

  it.each(['forest', 'village', 'pass'] as const)(
    'assigns a positive fade weight to %s only',
    (kind) => {
      const weights = zoneWeights([{ ...zone, kind }], 'road-1', 90);
      for (const channel of ['forest', 'village', 'pass'] as const) {
        expect(weights[channel]).toBeCloseTo(channel === kind ? 0.5 : 0, 10);
      }
    },
  );

  it.each([NaN, Infinity, -Infinity])(
    'rejects nonfinite distance %s even with no zones',
    (distM) => {
      for (const zones of [[], [zone]])
        rangeError(() => zoneWeights(zones, 'road-1', distM), 'distM');
    },
  );
});

describe('worldMix vehicle and weather', () => {
  it('returns exactly the eleven channels for an idling engine at noon', () => {
    const result = mix();
    expect(Object.keys(result).sort()).toEqual([...channels].sort());
    const expected: WorldMix = {
      engineGain: 0.25,
      engineRpm: 0.15,
      brake: 0,
      gravel: 0,
      wind: 0.05,
      rain: 0,
      cicada: 0,
      river: 0,
      rooster: 0,
      cricket: 0,
      khen: 0,
    };
    for (const key of channels) expect(result[key]).toBeCloseTo(expected[key], 10);
  });

  it('keeps wind when the engine is off and the bike is coasting', () => {
    const result = mix({ engineOn: false, speedMps: 10, throttle: 1 });
    expect(result.engineGain).toBeCloseTo(0, 10);
    expect(result.engineRpm).toBeCloseTo(0, 10);
    expect(result.wind).toBeCloseTo(0.1625, 10);
  });

  it('mixes half speed and full throttle', () => {
    const result = mix({ speedMps: 10, throttle: 1 });
    expect(result.engineGain).toBeCloseTo(0.675, 10);
    expect(result.engineRpm).toBeCloseTo(0.7, 10);
  });

  it('keeps the engine response linear at fractional speed and throttle', () => {
    const result = mix({ speedMps: 5, throttle: 0.4 });
    expect(result.engineGain).toBeCloseTo(0.4375, 10);
    expect(result.engineRpm).toBeCloseTo(0.4, 10);
  });

  it.each([
    [0, 0],
    [2.5, 0.3],
    [5, 0.6],
    [8, 0.6],
  ])('scales full braking at %s m/s', (speedMps, expected) => {
    expect(mix({ speedMps, brake: 1 }).brake).toBeCloseTo(expected, 10);
    expect(mix({ speedMps, brake: 0.5 }).brake).toBeCloseTo(expected / 2, 10);
    expect(mix({ speedMps, brake: 0 }).brake).toBeCloseTo(0, 10);
  });

  it.each([
    ['road', 0, 0],
    ['road', 4, 0],
    ['road', 16, 0],
    ['shoulder', 0, 0],
    ['shoulder', 4, 0.25],
    ['shoulder', 8, 0.5],
    ['shoulder', 16, 0.5],
    ['offroad', 0, 0],
    ['offroad', 4, 0.4],
    ['offroad', 8, 0.8],
    ['offroad', 16, 0.8],
  ] as const)('mixes gravel on %s at %s m/s', (surface, speedMps, expected) => {
    expect(mix({ surface, speedMps }).gravel).toBeCloseTo(expected, 10);
  });

  it.each([
    [10, -0.05, 1, true, 0.5625],
    [10, -0.05, 0.4, false, 0.3125],
    [20, -0.1, 1, true, 1],
    [10, 0, 0, false, 0.1625],
    [10, 0.1, 0, false, 0.1625],
    [10, -0.1, 0, false, 0.2625],
    [10, -0.2, 0, false, 0.2625],
    [0, -0.1, 0, false, 0.05],
  ] as const)(
    'wind at speed=%s grade=%s pass=%s rain=%s',
    (speedMps, grade, pass, raining, expected) => {
      expect(
        mix({ speedMps, grade, raining, zones: { forest: 0, village: 0, pass } }).wind,
      ).toBeCloseTo(expected, 10);
    },
  );

  it('switches rain and adds exactly 0.1 wind below the cap', () => {
    expect(mix({ raining: true }).rain).toBeCloseTo(0.7, 10);
    expect(mix({ raining: false }).rain).toBeCloseTo(0, 10);
    expect(mix({ raining: true }).wind - mix().wind).toBeCloseTo(0.1, 10);
  });

  it.each([
    [5, 10],
    [20, 40],
    [0.5, 1],
  ])('normalizes speed %s by the supplied maximum %s', (speedMps, maxSpeedMps) => {
    const result = mix({ speedMps, maxSpeedMps, throttle: 1 });
    expect(result.engineGain).toBeCloseTo(0.675, 10);
    expect(result.engineRpm).toBeCloseTo(0.7, 10);
    expect(result.wind).toBeCloseTo(0.1625, 10);
  });

  it('uses actual speed for braking and gravel even above a low maximum', () => {
    const patch = { maxSpeedMps: 2, brake: 1, surface: 'shoulder' } as const;
    const atMax = mix({ ...patch, speedMps: 2 });
    const overspeed = mix({ ...patch, speedMps: 4 });
    expect(atMax.brake).toBeCloseTo(0.24, 10);
    expect(overspeed.brake).toBeCloseTo(0.48, 10);
    expect(atMax.gravel).toBeCloseTo(0.125, 10);
    expect(overspeed.gravel).toBeCloseTo(0.25, 10);
    expect(overspeed.wind).toBeCloseTo(atMax.wind, 10);
    expect(overspeed.engineRpm).toBeCloseTo(atMax.engineRpm, 10);
  });

  it('clamps speed ratio above max without rejecting downhill overspeed', () => {
    const patch = {
      throttle: 1,
      brake: 1,
      grade: -0.05,
      surface: 'offroad',
      riverDistM: 110,
      zones: { forest: 1, village: 1, pass: 0.5 },
    } as const;
    const atMax = mix({ ...patch, speedMps: 20 });
    const aboveMax = mix({ ...patch, speedMps: 40 });
    for (const key of channels) expect(aboveMax[key]).toBeCloseTo(atMax[key], 10);
    expect(atMax.engineGain).toBeCloseTo(0.85, 10);
    expect(atMax.engineRpm).toBeCloseTo(1, 10);
  });
});

describe('worldMix time windows and places', () => {
  const windows = [
    { channel: 'cicada', start: 360, end: 1080, middle: 720, outside: 1200, peak: 0.5 },
    { channel: 'rooster', start: 270, end: 390, middle: 330, outside: 720, peak: 0.5 },
    { channel: 'cricket', start: 1110, end: 300, middle: 0, outside: 720, peak: 0.2 },
    { channel: 'khen', start: 480, end: 1260, middle: 720, outside: 0, peak: 0.35 },
  ] as const;
  for (const { channel, start, end, middle, outside, peak } of windows) {
    it.each([
      [start, 0],
      [start + 15, peak / 2],
      [start + 30, peak],
      [middle, peak],
      [end - 30, peak],
      [end - 15, peak / 2],
      [end, 0],
      [outside, 0],
    ])(`${channel} at minute %s`, (clockMin, expected) => {
      expect(mix({ clockMin, zones: { forest: 1, village: 1, pass: 0 } })[channel]).toBeCloseTo(
        expected,
        10,
      );
    });
  }

  it.each([
    [1439, 0.4],
    [0, 0.4],
    [285, 0.2],
    [300, 0],
  ])('cricket crosses midnight at %s', (clockMin, expected) => {
    expect(mix({ clockMin }).cricket).toBeCloseTo(expected, 10);
  });

  it.each([
    0, 285, 300, 270, 285, 330, 375, 390, 360, 375, 480, 495, 720, 1065, 1080, 1110, 1125, 1245,
    1260, 1439,
  ])('normalizes accumulated days at minute %s', (clockMin) => {
    const patch = {
      zones: { forest: 0.8, village: 0.6, pass: 0.4 },
      riverDistM: 110,
      speedMps: 10,
    };
    const first = mix({ ...patch, clockMin });
    for (const days of [1, 3, 1000]) {
      const later = mix({ ...patch, clockMin: days * 1440 + clockMin });
      for (const key of channels) expect(later[key]).toBeCloseTo(first[key], 10);
    }
  });

  it.each([
    [null, 0],
    [0, 0.6],
    [20, 0.6],
    [110, 0.3],
    [200, 0],
    [500, 0],
  ] as const)('attenuates river at %s m', (riverDistM, expected) => {
    expect(mix({ riverDistM }).river).toBeCloseTo(expected, 10);
  });

  it.each([
    ['cicada', 720, 0.5, 0],
    ['cricket', 0, 0.2, 0],
    ['khen', 720, 0.35, 0],
    ['rooster', 330, 0.5, 0.5],
    ['river', 720, 0.6, 0.6],
  ] as const)('rain gates %s correctly', (channel, clockMin, dry, wet) => {
    const patch = { clockMin, riverDistM: 20, zones: { forest: 1, village: 1, pass: 0 } };
    expect(mix(patch)[channel]).toBeCloseTo(dry, 10);
    expect(mix({ ...patch, raining: true })[channel]).toBeCloseTo(wet, 10);
  });

  it.each([
    ['cicada', 720, 0.5],
    ['river', 720, 0.6],
    ['rooster', 330, 0.5],
    ['cricket', 0, 0.2],
    ['khen', 720, 0.35],
  ] as const)('masks %s by calm=0.7 at half speed and 0.4 at max', (channel, clockMin, peak) => {
    const patch = { clockMin, riverDistM: 20, zones: { forest: 1, village: 1, pass: 0 } };
    expect(mix({ ...patch, speedMps: 10 })[channel]).toBeCloseTo(peak * 0.7, 10);
    expect(mix({ ...patch, speedMps: 20 })[channel]).toBeCloseTo(peak * 0.4, 10);
  });

  it('scales fractional forest/village weights and village suppression of crickets', () => {
    const zones = { forest: 0.4, village: 0.6, pass: 0 };
    expect(mix({ zones }).cicada).toBeCloseTo(0.2, 10);
    expect(mix({ zones }).khen).toBeCloseTo(0.21, 10);
    expect(mix({ zones, clockMin: 330 }).rooster).toBeCloseTo(0.3, 10);
    expect(mix({ zones, clockMin: 0 }).cricket).toBeCloseTo(0.28, 10);
  });
});

describe('worldMix RangeErrors name the offending field', () => {
  const invalid: ReadonlyArray<readonly [keyof SoundScene, readonly number[]]> = [
    ['speedMps', [-1, NaN, Infinity, -Infinity]],
    ['maxSpeedMps', [0, -1, NaN, Infinity, -Infinity]],
    ['throttle', [-0.01, 1.01, NaN, Infinity, -Infinity]],
    ['brake', [-0.01, 1.01, NaN, Infinity, -Infinity]],
    ['grade', [NaN, Infinity, -Infinity]],
    ['clockMin', [-1, NaN, Infinity, -Infinity]],
    ['riverDistM', [-1, NaN, Infinity, -Infinity]],
  ];
  for (const [field, values] of invalid) {
    it.each(values)(`rejects ${field}=%s even with engine off and rain on`, (value) => {
      rangeError(() => mix({ [field]: value, engineOn: false, raining: true }), field);
    });
  }
  for (const field of ['forest', 'village', 'pass'] as const) {
    it.each([-0.01, 1.01, NaN, Infinity, -Infinity])(`rejects zones.${field}=%s`, (value) => {
      rangeError(
        () => mix({ zones: { ...base.zones, [field]: value }, raining: true }),
        `zones.${field}`,
      );
    });
  }
});

const unit = fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true });
const nonnegative = fc.double({ min: 0, max: 1e6, noNaN: true, noDefaultInfinity: true });
const sceneArbitrary: fc.Arbitrary<SoundScene> = fc.record({
  engineOn: fc.boolean(),
  speedMps: nonnegative,
  maxSpeedMps: fc.double({ min: 0.01, max: 1e4, noNaN: true, noDefaultInfinity: true }),
  throttle: unit,
  brake: unit,
  grade: fc.double({ min: -10, max: 10, noNaN: true, noDefaultInfinity: true }),
  surface: fc.constantFrom('road', 'shoulder', 'offroad'),
  raining: fc.boolean(),
  clockMin: nonnegative,
  riverDistM: fc.option(nonnegative, { nil: null }),
  zones: fc.record({ forest: unit, village: unit, pass: unit }),
});
const propertyOptions = { seed: 20261223, numRuns: 200 };

describe('world sound properties', () => {
  it('returns every channel finite and in [0,1] without mutating deeply frozen scenes', () => {
    fc.assert(
      fc.property(sceneArbitrary, (scene) => {
        const before = { ...scene, zones: { ...scene.zones } };
        Object.freeze(scene.zones);
        Object.freeze(scene);
        const result = worldMix(scene);
        expect(Object.keys(result).sort()).toEqual([...channels].sort());
        for (const key of channels) {
          expect(Number.isFinite(result[key])).toBe(true);
          expect(result[key]).toBeGreaterThanOrEqual(0);
          expect(result[key]).toBeLessThanOrEqual(1);
        }
        expect(scene).toEqual(before);
      }),
      propertyOptions,
    );
  });

  it('keeps engine channels nondecreasing as throttle or speed increases', () => {
    fc.assert(
      fc.property(sceneArbitrary, unit, unit, unit, unit, (scene, a, b, speedA, speedB) => {
        const lowThrottle = worldMix({ ...scene, engineOn: true, throttle: Math.min(a, b) });
        const highThrottle = worldMix({ ...scene, engineOn: true, throttle: Math.max(a, b) });
        const lowSpeed = worldMix({
          ...scene,
          engineOn: true,
          speedMps: 2 * scene.maxSpeedMps * Math.min(speedA, speedB),
        });
        const highSpeed = worldMix({
          ...scene,
          engineOn: true,
          speedMps: 2 * scene.maxSpeedMps * Math.max(speedA, speedB),
        });
        for (const key of ['engineGain', 'engineRpm'] as const) {
          expect(highThrottle[key]).toBeGreaterThanOrEqual(lowThrottle[key]);
          expect(highSpeed[key]).toBeGreaterThanOrEqual(lowSpeed[key]);
        }
      }),
      propertyOptions,
    );
  });

  it('keeps wind nondecreasing with speed or a steeper descent', () => {
    fc.assert(
      fc.property(sceneArbitrary, unit, unit, unit, unit, (scene, speedA, speedB, a, b) => {
        const slow = worldMix({
          ...scene,
          speedMps: 2 * scene.maxSpeedMps * Math.min(speedA, speedB),
        });
        const fast = worldMix({
          ...scene,
          speedMps: 2 * scene.maxSpeedMps * Math.max(speedA, speedB),
        });
        const shallow = worldMix({ ...scene, grade: -0.2 * Math.min(a, b) });
        const steep = worldMix({ ...scene, grade: -0.2 * Math.max(a, b) });
        expect(fast.wind).toBeGreaterThanOrEqual(slow.wind);
        expect(steep.wind).toBeGreaterThanOrEqual(shallow.wind);
      }),
      propertyOptions,
    );
  });

  it('does not mutate frozen zone lists, entries or settings', () => {
    const frozenZone = Object.freeze({ ...zone });
    const zones = Object.freeze([frozenZone]);
    expect(parseSoundZones(zones)).toEqual([zone]);
    expect(SoundZoneSchema.parse(frozenZone)).toEqual(zone);
    expect(zoneWeights(zones, 'road-1', 150).forest).toBeCloseTo(1, 10);
    expect(zones).toEqual([zone]);
    const settings = Object.freeze({ world: 0.3, effects: 0.4, extra: true });
    expect(parseSoundSettings(settings)).toEqual({ world: 0.3, effects: 0.4 });
    expect(settings).toEqual({ world: 0.3, effects: 0.4, extra: true });
  });
});

describe('soundBus / sound settings', () => {
  it('declares exactly the six effects and both defaults', () => {
    expect(SOUND_EFFECTS).toEqual(['crash', 'horn', 'refuel', 'stamp', 'quest', 'photo']);
    expect(DEFAULT_SOUND_SETTINGS.world).toBeCloseTo(0.7, 10);
    expect(DEFAULT_SOUND_SETTINGS.effects).toBeCloseTo(0.8, 10);
  });

  it.each([
    ['crash', 'world'],
    ['horn', 'effects'],
    ['refuel', 'effects'],
    ['stamp', 'effects'],
    ['quest', 'effects'],
    ['photo', 'effects'],
  ] as const)('routes %s to %s', (effect: SoundEffect, bus) => {
    expect(soundBus(effect)).toBe(bus);
  });

  it.each([
    [null, 0.7, 0.8],
    ['settings', 0.7, 0.8],
    [[], 0.7, 0.8],
    [[0, 1], 0.7, 0.8],
    [undefined, 0.7, 0.8],
    [42, 0.7, 0.8],
    [false, 0.7, 0.8],
    [{}, 0.7, 0.8],
    [{ world: 0.2 }, 0.2, 0.8],
    [{ effects: 0.3 }, 0.7, 0.3],
    [{ world: NaN, effects: 0.3 }, 0.7, 0.3],
    [{ world: 0.2, effects: NaN }, 0.2, 0.8],
    [{ world: Infinity, effects: -Infinity }, 0.7, 0.8],
    [{ world: -Infinity, effects: Infinity }, 0.7, 0.8],
    [{ world: '0.2', effects: '0.3' }, 0.7, 0.8],
    [{ world: null, effects: true }, 0.7, 0.8],
    [{ world: -1, effects: 2 }, 0, 1],
    [{ world: 2, effects: -1 }, 1, 0],
    [{ world: 0, effects: 1 }, 0, 1],
    [{ world: 1, effects: 0 }, 1, 0],
    [{ world: 0.2, effects: 0.3, extra: 99 }, 0.2, 0.3],
    [Object.assign([], { world: 0, effects: 0 }), 0.7, 0.8],
  ] as const)('parses settings %j field by field without throwing', (raw, world, effects) => {
    const result = parseSoundSettings(raw);
    expect(Object.keys(result).sort()).toEqual(['effects', 'world']);
    expect(result.world).toBeCloseTo(world, 10);
    expect(result.effects).toBeCloseTo(effects, 10);
  });

  it('returns fresh objects and changing a result cannot change defaults or future results', () => {
    for (const raw of [null, {}, { world: 0.7, effects: 0.8 }]) {
      const first = parseSoundSettings(raw);
      const second = parseSoundSettings(raw);
      expect(first).not.toBe(DEFAULT_SOUND_SETTINGS);
      expect(first).not.toBe(second);
      first.world = 0;
      first.effects = 0;
      expect(DEFAULT_SOUND_SETTINGS.world).toBeCloseTo(0.7, 10);
      expect(DEFAULT_SOUND_SETTINGS.effects).toBeCloseTo(0.8, 10);
      expect(second.world).toBeCloseTo(0.7, 10);
      expect(second.effects).toBeCloseTo(0.8, 10);
      expect(parseSoundSettings(null)).toEqual({ world: 0.7, effects: 0.8 });
    }
  });
});
