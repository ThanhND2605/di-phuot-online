import { BIKE_RADIUS_M } from '../ride/obstacles.ts';
import { requireRange } from '../sim/validate.ts';
import type { Vec2 } from '../geo/projection.ts';

/** How long before the bike arrives people and animals start to move. */
export const DODGE_NOTICE_S = 0.8;

const HOP_MPS = 6;
const STEP_MPS = 2.5;
const RETURN_MPS = 1.4;
/** Kept between the bike and whoever stepped aside in time. */
const SPARE_M = 0.2;
/** Keeps rounding from letting a clamped body touch the bike. */
const HAIR_M = 1e-9;

/** Metres added to a body's own place, east and north. */
export interface Dodge {
  readonly dx: number;
  readonly dy: number;
}
export interface DodgeInput {
  dtS: number;
  /** The place the body would have without the rider. */
  body: { x: number; y: number; radiusM: number };
  rider: {
    /** What the bike covered in this frame. */
    from: Vec2;
    to: Vec2;
    /** Clockwise from north. */
    headingRad: number;
    /** Road metres per second, which is SPEED_SCALE times what the dial shows. */
    speedMps: number;
  };
}

export const NO_DODGE: Dodge = Object.freeze({ dx: 0, dy: 0 });

function towards(from: Dodge, dx: number, dy: number, stepM: number): Dodge {
  const leftX = dx - from.dx;
  const leftY = dy - from.dy;
  const leftM = Math.hypot(leftX, leftY);
  if (leftM <= stepM) return dx === 0 && dy === 0 ? NO_DODGE : { dx, dy };
  return { dx: from.dx + (leftX * stepM) / leftM, dy: from.dy + (leftY * stepM) / leftM };
}

/**
 * Steps out of the rider's way in time, waits and walks back. However late the warning, the
 * body never ends a frame within reach of the ground the bike covered in it.
 */
export function stepDodge(dodge: Dodge, { dtS, body, rider }: DodgeInput): Dodge {
  const { from, to, headingRad, speedMps } = rider;
  requireRange('dtS', dtS);
  requireRange('body.radiusM', body.radiusM);
  requireRange('rider.speedMps', speedMps);
  for (const value of [dodge.dx, dodge.dy, body.x, body.y, from.x, from.y, to.x, to.y, headingRad])
    requireRange('dodge position', value, -Infinity);
  if (dtS === 0) return dodge;

  const clearM = body.radiusM + BIKE_RADIUS_M;
  const sin = Math.sin(headingRad);
  const cos = Math.cos(headingRad);
  const x = body.x + dodge.dx - to.x;
  const y = body.y + dodge.dy - to.y;
  const aheadM = x * sin + y * cos;
  const sideM = x * cos - y * sin;
  const ownSideM = (body.x - to.x) * cos - (body.y - to.y) * sin;
  const side = sideM < 0 ? -1 : 1;
  const lineM = clearM + SPARE_M;
  const near = speedMps > 0 && aheadM > -clearM && aheadM - clearM < speedMps * DODGE_NOTICE_S;

  let next = dodge;
  if (near && Math.abs(ownSideM) < 2 * lineM) {
    // Those further out move a little as well, so that a herd parts instead of piling up.
    const wantedM = side * (lineM + Math.max(0, ownSideM * side) / 2);
    const moveM = wantedM - ownSideM;
    const leftS = Math.max(0, aheadM - clearM) / speedMps;
    const paceMps = Math.abs(wantedM - sideM) / Math.max(leftS, 1e-3);
    const stepM = dtS * Math.max(STEP_MPS, Math.min(HOP_MPS, paceMps));
    next = towards(dodge, moveM * cos, -moveM * sin, stepM);
  } else if (dodge.dx !== 0 || dodge.dy !== 0) next = towards(dodge, 0, 0, RETURN_MPS * dtS);

  return clearOfPath(next, body, rider, clearM);
}

function clearOfPath(
  dodge: Dodge,
  body: DodgeInput['body'],
  { from, to, headingRad }: DodgeInput['rider'],
  clearM: number,
): Dodge {
  const px = body.x + dodge.dx;
  const py = body.y + dodge.dy;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthM = Math.hypot(dx, dy);
  const ux = lengthM > 0 ? dx / lengthM : Math.sin(headingRad);
  const uy = lengthM > 0 ? dy / lengthM : Math.cos(headingRad);
  const alongM = (px - from.x) * ux + (py - from.y) * uy;
  const nearestM = Math.max(0, Math.min(lengthM, alongM));
  const awayX = px - from.x - ux * nearestM;
  const awayY = py - from.y - uy * nearestM;
  const awayM = Math.hypot(awayX, awayY);
  if (awayM >= clearM) return dodge;
  // Off the line of a moving bike: pushed straight ahead, they would run in front of it.
  if (lengthM > 0 || awayM < HAIR_M) {
    const sideM = (px - from.x) * uy - (py - from.y) * ux;
    const pastM = alongM - nearestM;
    const wantedM = Math.sqrt(clearM * clearM - pastM * pastM) + HAIR_M;
    const moveM = (sideM < 0 ? -wantedM : wantedM) - sideM;
    return { dx: dodge.dx + moveM * uy, dy: dodge.dy - moveM * ux };
  }
  const push = (clearM + HAIR_M) / awayM - 1;
  return { dx: dodge.dx + awayX * push, dy: dodge.dy + awayY * push };
}
