import { expect, it } from 'vitest';
import { STEER_SHOULDER_M, worldMix } from '@phuot/shared';
import { buildSoundScene, type RideSoundState } from './sound-scene';

const driver: RideSoundState = {
  role: 'driver',
  crashed: false,
  rescuing: false,
  fuelL: 1,
  speedMps: 10,
  maxSpeedMps: 20,
  throttle: 0.65,
  brake: 0.15,
  travelGrade: -0.12,
  surface: 'offroad',
  lateralM: 0,
  roadHalfWidthM: 3,
  raining: true,
  clockMin: 900,
};

it('preserves the driver physics command, surface and grade in the travel direction', () => {
  const scene = buildSoundScene(driver);
  expect(scene).toEqual({
    engineOn: true,
    speedMps: 10,
    maxSpeedMps: 20,
    throttle: 0.65,
    brake: 0.15,
    grade: -0.12,
    surface: 'offroad',
    raining: true,
    clockMin: 900,
    zones: { forest: 0, village: 0, pass: 0 },
    riverDistM: null,
  });
  expect(worldMix(scene).engineGain).toBeGreaterThan(0);
});

it.each([
  { lateralM: 0, surface: 'road' },
  { lateralM: 3, surface: 'road' },
  { lateralM: -3.1, surface: 'shoulder' },
  { lateralM: 3 + STEER_SHOULDER_M, surface: 'shoulder' },
  { lateralM: -4 - STEER_SHOULDER_M, surface: 'offroad' },
])('passenger hears the engine with unknown pedals at $lateralM m', ({ lateralM, surface }) => {
  const scene = buildSoundScene({ ...driver, role: 'passenger', lateralM });
  expect(scene).toMatchObject({ engineOn: true, throttle: 0, brake: 0, surface });
});

it.each([
  { role: 'walker' as const, maxSpeedMps: 0 },
  { crashed: true },
  { rescuing: true },
  { fuelL: 0 },
])('turns the engine off safely for %j', (patch) => {
  const scene = buildSoundScene({ ...driver, ...patch });
  expect(scene.engineOn).toBe(false);
  expect(() => worldMix(scene)).not.toThrow();
  expect(worldMix(scene).engineGain).toBe(0);
});

it('uses the supplied autopilot pedals even when manual pedals are idle, and clamps pedals', () => {
  // The bridge supplies sim.steering()'s result; no manual-keyboard state enters the builder.
  const auto = buildSoundScene({ ...driver, throttle: 0.82, brake: 0.37 });
  expect(auto).toMatchObject({ throttle: 0.82, brake: 0.37 });
  expect(worldMix(auto).engineGain).toBeGreaterThan(
    worldMix(buildSoundScene({ ...driver, throttle: 0 })).engineGain,
  );
  expect(buildSoundScene({ ...driver, throttle: 5, brake: -2 })).toMatchObject({
    throttle: 1,
    brake: 0,
  });
  expect(buildSoundScene({ ...driver, throttle: -1, brake: 3 })).toMatchObject({
    throttle: 0,
    brake: 1,
  });
});
