import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  clampPhotoCamera,
  stepPhotoCamera,
  PHOTO_RADIUS_M,
  PHOTO_MAX_HEIGHT_M,
  PHOTO_MIN_CLEARANCE_M,
  PHOTO_MOVE_MPS,
  PHOTO_PITCH_MIN_RAD,
  PHOTO_PITCH_MAX_RAD,
} from './camera.ts';
import type { PhotoCameraState, PhotoCameraInput, Vec3 } from './camera.ts';

const anchor: Vec3 = Object.freeze({ x: 10, y: 20, z: -30 });
const state = (patch: Partial<PhotoCameraState> = {}): PhotoCameraState => ({
  ...anchor,
  y: 25,
  yawRad: 0,
  pitchRad: 0,
  ...patch,
});
const input = (patch: Partial<PhotoCameraInput> = {}): PhotoCameraInput => ({
  forward: 0,
  right: 0,
  up: 0,
  yawDeltaRad: 0,
  pitchDeltaRad: 0,
  ...patch,
});
const ground = () => 0;

function position(actual: PhotoCameraState, x: number, y: number, z: number): void {
  expect(actual.x).toBeCloseTo(x, 10);
  expect(actual.y).toBeCloseTo(y, 10);
  expect(actual.z).toBeCloseTo(z, 10);
}

describe('photo camera contract (photo-design §1.1)', () => {
  it('exports the specified constants and applies them when clamping', () => {
    expect([
      PHOTO_RADIUS_M,
      PHOTO_MAX_HEIGHT_M,
      PHOTO_MIN_CLEARANCE_M,
      PHOTO_MOVE_MPS,
      PHOTO_PITCH_MIN_RAD,
      PHOTO_PITCH_MAX_RAD,
    ]).toEqual([25, 15, 0.8, 6, -1.2, 1.2]);
    position(clampPhotoCamera(state({ y: 100 }), anchor, ground), 10, 35, -30);
  });

  it.each([
    { patch: { forward: 1 }, yaw: 0, pitch: 0, x: 10, y: 25, z: -33 },
    { patch: { forward: 1 }, yaw: Math.PI / 2, pitch: 0, x: 7, y: 25, z: -30 },
    { patch: { right: 1 }, yaw: 0, pitch: 0, x: 13, y: 25, z: -30 },
    { patch: { right: 1 }, yaw: Math.PI / 2, pitch: 0, x: 10, y: 25, z: -33 },
    { patch: { up: 1 }, yaw: 0, pitch: 0, x: 10, y: 28, z: -30 },
    { patch: { forward: 1 }, yaw: 0, pitch: 1, x: 10, y: 25, z: -33 },
  ])('moves horizontally/vertically with YXZ convention: %j', ({ patch, yaw, pitch, x, y, z }) => {
    // 6 m/s * 0.5 s = 3 m; pitch never contributes to translation.
    position(
      stepPhotoCamera(state({ yawRad: yaw, pitchRad: pitch }), input(patch), anchor, ground, 0.5),
      x,
      y,
      z,
    );
  });

  it.each(['forward', 'right', 'up'] as const)('clamps both signs of %s independently', (axis) => {
    for (const sign of [-1, 1]) {
      expect(stepPhotoCamera(state(), input({ [axis]: sign * 5 }), anchor, ground, 0.25)).toEqual(
        stepPhotoCamera(state(), input({ [axis]: sign }), anchor, ground, 0.25),
      );
    }
  });

  it('uses the updated yaw before moving, without normalizing diagonal input', () => {
    position(
      stepPhotoCamera(
        state(),
        input({ forward: 1, right: 1, yawDeltaRad: Math.PI / 2 }),
        anchor,
        ground,
        1,
      ),
      4,
      25,
      -36,
    );
  });

  it.each([
    [(3 * Math.PI) / 2, -Math.PI / 2],
    [Math.PI, Math.PI],
    [-Math.PI, Math.PI],
    [2 * Math.PI, 0],
  ])('wraps yaw %s into (−π, π]', (yawRad, expected) => {
    expect(clampPhotoCamera(state({ yawRad }), anchor, ground).yawRad).toBeCloseTo(expected, 12);
    expect(
      stepPhotoCamera(state(), input({ yawDeltaRad: yawRad }), anchor, ground, 0).yawRad,
    ).toBeCloseTo(expected, 12);
  });

  it('preserves already valid position and angles exactly', () => {
    const before = Object.freeze(state({ yawRad: 0.7, pitchRad: -0.4 }));
    expect(clampPhotoCamera(before, anchor, ground)).toEqual(before);
    expect(stepPhotoCamera(before, input(), anchor, ground, 0)).toEqual(before);
  });

  it.each([
    [-2, -1.2],
    [2, 1.2],
    [0.7, 0.7],
  ])('clamps pitch %s, preserving valid angles', (pitchRad, expected) => {
    expect(clampPhotoCamera(state({ pitchRad }), anchor, ground).pitchRad).toBe(expected);
    expect(
      stepPhotoCamera(state(), input({ pitchDeltaRad: pitchRad }), anchor, ground, 0).pitchRad,
    ).toBe(expected);
  });

  it('projects along the direction from a nonzero anchor, then samples ground at the projected x,z', () => {
    // Delta (30,40) has length 50: scale by 25/50 => (15,20), endpoint (25,-10).
    const groundAt = (x: number, z: number) => x / 10 + z / 10;
    const result = clampPhotoCamera(state({ x: 40, z: 10, y: -100 }), anchor, groundAt);
    position(result, 25, 2.3, -10); // (25 - 10)/10 + 0.8 = 2.3, not 5.8 at old position.
    expect(Math.hypot(result.x - anchor.x, result.z - anchor.z)).toBeCloseTo(25, 12);
  });

  it('caps height relative to anchor.y', () => {
    position(clampPhotoCamera(state({ y: 100 }), anchor, ground), 10, 35, -30);
  });

  it('lets the terrain floor win when it exceeds the ceiling', () => {
    position(
      clampPhotoCamera(state({ y: 100 }), anchor, () => 40),
      10,
      40.8,
      -30,
    );
  });

  it('dtS=0 rotates and clamps without translation, preserving frozen inputs', () => {
    const before = Object.freeze(state({ x: 40, z: 10, y: 100 }));
    const controls = Object.freeze(
      input({ forward: 1, right: 1, up: 1, yawDeltaRad: Math.PI / 2, pitchDeltaRad: 2 }),
    );
    const result = stepPhotoCamera(before, controls, anchor, ground, 0);
    expect(result).toEqual({ x: 25, y: 35, z: -10, yawRad: Math.PI / 2, pitchRad: 1.2 });
    expect(before).toEqual(state({ x: 40, z: 10, y: 100 }));
  });

  it.each([-1, NaN, Infinity, -Infinity])('rejects invalid dtS %s with RangeError', (dtS) => {
    expect(() => stepPhotoCamera(state(), input(), anchor, ground, dtS)).toThrow(RangeError);
  });

  for (const key of ['x', 'y', 'z', 'yawRad', 'pitchRad'] as const) {
    it.each([NaN, Infinity, -Infinity])(
      `rejects nonfinite state.${key} %s in both functions`,
      (value) => {
        expect(() => clampPhotoCamera(state({ [key]: value }), anchor, ground)).toThrow(RangeError);
        expect(() => stepPhotoCamera(state({ [key]: value }), input(), anchor, ground, 0)).toThrow(
          RangeError,
        );
      },
    );
  }
  for (const key of ['x', 'y', 'z'] as const) {
    it.each([NaN, Infinity, -Infinity])(`rejects nonfinite anchor.${key} %s`, (value) => {
      const badAnchor = { ...anchor, [key]: value };
      expect(() => clampPhotoCamera(state(), badAnchor, ground)).toThrow(RangeError);
      expect(() => stepPhotoCamera(state(), input(), badAnchor, ground, 0)).toThrow(RangeError);
    });
  }
  it.each(['yawDeltaRad', 'pitchDeltaRad'] as const)('rejects nonfinite input angle %s', (key) => {
    for (const value of [NaN, Infinity, -Infinity]) {
      expect(() => stepPhotoCamera(state(), input({ [key]: value }), anchor, ground, 0)).toThrow(
        RangeError,
      );
    }
  });
  it.each([NaN, Infinity, -Infinity])('rejects nonfinite terrain result %s', (value) => {
    expect(() => clampPhotoCamera(state(), anchor, () => value)).toThrow(RangeError);
    expect(() => stepPhotoCamera(state(), input(), anchor, () => value, 1)).toThrow(RangeError);
  });

  it('satisfies bounds for generated finite cameras/inputs/terrain and is idempotent (property)', () => {
    // Bounded finite doubles avoid arithmetic overflow unrelated to the geometric contract.
    const finite = fc.double({ min: -1000, max: 1000, noNaN: true, noDefaultInfinity: true });
    const vector = fc.record({ x: finite, y: finite, z: finite });
    const camera = fc.record({ x: finite, y: finite, z: finite, yawRad: finite, pitchRad: finite });
    const controls = fc.record({
      forward: finite,
      right: finite,
      up: finite,
      yawDeltaRad: finite,
      pitchDeltaRad: finite,
    });
    fc.assert(
      fc.property(
        camera,
        controls,
        vector,
        finite,
        finite,
        finite,
        fc.double({ min: 0, max: 10, noNaN: true, noDefaultInfinity: true }),
        (before, movement, origin, base, slopeX, slopeZ, dtS) => {
          const groundAt = (x: number, z: number) => base + slopeX * x + slopeZ * z;
          for (const result of [
            clampPhotoCamera(before, origin, groundAt),
            stepPhotoCamera(before, movement, origin, groundAt, dtS),
          ]) {
            expect(Math.hypot(result.x - origin.x, result.z - origin.z)).toBeLessThanOrEqual(
              25 + 1e-9,
            );
            expect(result.y).toBeGreaterThanOrEqual(groundAt(result.x, result.z) + 0.8 - 1e-9);
            expect(result.y).toBeLessThanOrEqual(
              Math.max(origin.y + 15, groundAt(result.x, result.z) + 0.8) + 1e-9,
            );
            expect(result.yawRad).toBeGreaterThan(-Math.PI);
            expect(result.yawRad).toBeLessThanOrEqual(Math.PI);
            expect(result.pitchRad).toBeGreaterThanOrEqual(-1.2);
            expect(result.pitchRad).toBeLessThanOrEqual(1.2);
            const again = clampPhotoCamera(result, origin, groundAt);
            // Projection can move a few ulps on a second pass; compare numerically.
            for (const key of ['x', 'y', 'z', 'yawRad', 'pitchRad'] as const) {
              expect(again[key]).toBeCloseTo(result[key], 8);
            }
          }
        },
      ),
      { numRuns: 200, seed: 20261118 },
    );
  });
});
