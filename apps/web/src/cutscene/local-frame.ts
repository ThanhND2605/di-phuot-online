import type { Local } from '@phuot/shared';

export interface PlayerFrame {
  x: number;
  y: number;
  elevM: number;
  headingRad: number;
}

export interface WorldPoint {
  x: number;
  y: number;
  z: number;
}

function finite(value: number): void {
  if (!Number.isFinite(value)) throw new RangeError('Cutscene coordinates must be finite');
}

/** Clockwise from north, normalized to [-PI, PI). Three.js yaw is its negative. */
export function worldHeading(localHeading: number, playerHeading: number): number {
  finite(localHeading);
  finite(playerHeading);
  const turn = 2 * Math.PI;
  const sum = (localHeading % turn) + (playerHeading % turn);
  return ((((sum + Math.PI) % turn) + turn) % turn) - Math.PI;
}

/** Pure by default; an optional output lets the render loop reuse its Vector3. */
export function localToWorld(
  local: Local,
  frame: PlayerFrame,
  out: WorldPoint = { x: 0, y: 0, z: 0 },
): WorldPoint {
  finite(local.right);
  finite(local.up);
  finite(local.forward);
  finite(frame.x);
  finite(frame.y);
  finite(frame.elevM);
  finite(frame.headingRad);
  const sin = Math.sin(frame.headingRad);
  const cos = Math.cos(frame.headingRad);
  // East/right is +X at north; geographic north is -Z in the renderer.
  out.x = frame.x + cos * local.right + sin * local.forward;
  out.y = frame.elevM + local.up;
  out.z = -frame.y + sin * local.right - cos * local.forward;
  return out;
}
