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
export function clampPhotoCamera(
  state: PhotoCameraState,
  anchor: Vec3,
  groundAt: GroundAt,
): PhotoCameraState {
  void state;
  void anchor;
  void groundAt;
  throw new Error('not implemented');
}
export function stepPhotoCamera(
  state: PhotoCameraState,
  input: PhotoCameraInput,
  anchor: Vec3,
  groundAt: GroundAt,
  dtS: number,
): PhotoCameraState {
  void state;
  void input;
  void anchor;
  void groundAt;
  void dtS;
  throw new Error('not implemented');
}
