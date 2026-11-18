import { clamp } from '../math/clamp.ts';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
export interface PhotoCameraState extends Vec3 {
  yawRad: number;
  pitchRad: number;
}
export interface PhotoCameraInput {
  forward: number;
  right: number;
  up: number;
  yawDeltaRad: number;
  pitchDeltaRad: number;
}
export type GroundAt = (x: number, z: number) => number;
export const PHOTO_RADIUS_M = 25;
export const PHOTO_MAX_HEIGHT_M = 15;
export const PHOTO_MIN_CLEARANCE_M = 0.8;
export const PHOTO_MOVE_MPS = 6;
export const PHOTO_PITCH_MIN_RAD = -1.2;
export const PHOTO_PITCH_MAX_RAD = 1.2;
function requireFinite(...values: number[]): void {
  if (values.some((value) => !Number.isFinite(value))) {
    throw new RangeError('Photo camera coordinates, angles and inputs must be finite');
  }
}

function validateCamera(state: PhotoCameraState, anchor: Vec3): void {
  requireFinite(state.x, state.y, state.z, state.yawRad, state.pitchRad);
  requireFinite(anchor.x, anchor.y, anchor.z);
}

function wrapYaw(yaw: number): number {
  requireFinite(yaw);
  // Avoid rounding valid angles when no wrapping is needed.
  if (yaw > -Math.PI && yaw <= Math.PI) return yaw;
  const wrapped = yaw % (2 * Math.PI);
  if (wrapped <= -Math.PI) return wrapped + 2 * Math.PI;
  if (wrapped > Math.PI) return wrapped - 2 * Math.PI;
  return wrapped;
}

export function clampPhotoCamera(
  state: PhotoCameraState,
  anchor: Vec3,
  groundAt: GroundAt,
): PhotoCameraState {
  validateCamera(state, anchor);
  let { x, z } = state;
  const dx = x - anchor.x;
  const dz = z - anchor.z;
  const h = Math.hypot(dx, dz);
  requireFinite(dx, dz, h);
  if (h > PHOTO_RADIUS_M) {
    const scale = PHOTO_RADIUS_M / h;
    x = anchor.x + dx * scale;
    z = anchor.z + dz * scale;
  }
  const ground = groundAt(x, z);
  requireFinite(ground);
  const floor = ground + PHOTO_MIN_CLEARANCE_M;
  const ceil = anchor.y + PHOTO_MAX_HEIGHT_M;
  const y = Math.max(Math.min(state.y, ceil), floor);
  requireFinite(x, y, z);
  return {
    x,
    y,
    z,
    yawRad: wrapYaw(state.yawRad),
    pitchRad: clamp(state.pitchRad, PHOTO_PITCH_MIN_RAD, PHOTO_PITCH_MAX_RAD),
  };
}
export function stepPhotoCamera(
  state: PhotoCameraState,
  input: PhotoCameraInput,
  anchor: Vec3,
  groundAt: GroundAt,
  dtS: number,
): PhotoCameraState {
  validateCamera(state, anchor);
  requireFinite(dtS, input.forward, input.right, input.up, input.yawDeltaRad, input.pitchDeltaRad);
  if (dtS < 0) throw new RangeError('dtS must be nonnegative');
  const yawRad = wrapYaw(state.yawRad + input.yawDeltaRad);
  const pitch = state.pitchRad + input.pitchDeltaRad;
  requireFinite(pitch);
  const pitchRad = clamp(pitch, PHOTO_PITCH_MIN_RAD, PHOTO_PITCH_MAX_RAD);
  const forward = clamp(input.forward, -1, 1);
  const right = clamp(input.right, -1, 1);
  const up = clamp(input.up, -1, 1);
  if (dtS === 0) return clampPhotoCamera({ ...state, yawRad, pitchRad }, anchor, groundAt);
  const sinYaw = Math.sin(yawRad);
  const cosYaw = Math.cos(yawRad);
  return clampPhotoCamera(
    {
      x: state.x + (-forward * sinYaw + right * cosYaw) * PHOTO_MOVE_MPS * dtS,
      y: state.y + up * PHOTO_MOVE_MPS * dtS,
      z: state.z + (-forward * cosYaw - right * sinYaw) * PHOTO_MOVE_MPS * dtS,
      yawRad,
      pitchRad,
    },
    anchor,
    groundAt,
  );
}
