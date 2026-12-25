import { sweepBox } from '../ride/obstacles.ts';
import { requireRange } from '../sim/validate.ts';

/**
 * Half the width of a bike with its rider. Narrower than BIKE_RADIUS_M on purpose: whoever rides
 * the centre line passes a coach in its own lane.
 */
export const RIDER_BODY_RADIUS_M = 0.35;
/** Left between the two after a contact, so that the next frame starts apart. */
const APART_M = 0.02;

interface Place {
  x: number;
  y: number;
}
export interface VehicleContactInput {
  /** Both moved from one place to the other during the same time. */
  rider: { from: Place; to: Place; headingRad: number; speedMps: number };
  vehicle: {
    from: Place & { headingRad: number };
    to: Place & { headingRad: number };
    /** Real metres per second, like the rider's: the impact ignores SPEED_SCALE. */
    speedMps: number;
    halfWidthM: number;
    halfLengthM: number;
  };
}
export interface VehicleContact {
  /** Closing speed square to the side that was hit; 0 when the vehicle pulls away. */
  impactMps: number;
  /** Where the rider ends up: just outside the vehicle at the end of its move. */
  x: number;
  y: number;
  /** Points from the vehicle to the rider. */
  normalX: number;
  normalY: number;
}

/** Across and along the vehicle. */
function local(at: Place, vehicle: Place & { headingRad: number }): Place {
  const dx = at.x - vehicle.x;
  const dy = at.y - vehicle.y;
  const sin = Math.sin(vehicle.headingRad);
  const cos = Math.cos(vehicle.headingRad);
  return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
}

/** Way out for a rider who already touches the box. */
function wayOut(at: Place, halfWidthM: number, halfLengthM: number) {
  const outX = Math.abs(at.x) - halfWidthM;
  const outY = Math.abs(at.y) - halfLengthM;
  const signX = at.x < 0 ? -1 : 1;
  const signY = at.y < 0 ? -1 : 1;
  if (outX > 0 && outY > 0) {
    const awayM = Math.hypot(outX, outY);
    return { x: (signX * outX) / awayM, y: (signY * outY) / awayM, awayM };
  }
  return outX > outY ? { x: signX, y: 0, awayM: outX } : { x: 0, y: signY, awayM: outY };
}

/** First touch between a rider and a vehicle that both move, or null when they miss. */
export function vehicleContact({ rider, vehicle }: VehicleContactInput): VehicleContact | null {
  const { from, to, halfWidthM, halfLengthM } = vehicle;
  for (const { x, y, headingRad } of [
    { ...rider.from, headingRad: rider.headingRad },
    { ...rider.to, headingRad: rider.headingRad },
    from,
    to,
  ]) {
    requireRange('contact x', x, -Infinity);
    requireRange('contact y', y, -Infinity);
    requireRange('contact heading', headingRad, -Infinity);
  }
  requireRange('rider.speedMps', rider.speedMps);
  requireRange('vehicle.speedMps', vehicle.speedMps);
  requireRange('halfWidthM', halfWidthM);
  requireRange('halfLengthM', halfLengthM);

  const start = local(rider.from, from);
  const end = local(rider.to, to);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dx === 0 && dy === 0) return null;
  let normal: Place;
  let at: Place;
  const out = wayOut(start, halfWidthM, halfLengthM);
  if (out.awayM <= RIDER_BODY_RADIUS_M) {
    if (dx * out.x + dy * out.y >= 0) return null;
    normal = out;
    const pushM = RIDER_BODY_RADIUS_M - out.awayM;
    at = { x: start.x + out.x * pushM, y: start.y + out.y * pushM };
  } else {
    const hit = sweepBox(vehicle, start.x, start.y, dx, dy, RIDER_BODY_RADIUS_M);
    if (!hit) return null;
    normal = { x: hit.normalX, y: hit.normalY };
    at = { x: start.x + dx * hit.t, y: start.y + dy * hit.t };
  }
  const sin = Math.sin(to.headingRad);
  const cos = Math.cos(to.headingRad);
  const normalX = normal.x * cos + normal.y * sin;
  const normalY = normal.y * cos - normal.x * sin;
  const closingMps =
    vehicle.speedMps * (sin * normalX + cos * normalY) -
    rider.speedMps * (Math.sin(rider.headingRad) * normalX + Math.cos(rider.headingRad) * normalY);
  const x = at.x + normal.x * APART_M;
  const y = at.y + normal.y * APART_M;
  return {
    impactMps: Math.max(0, closingMps),
    x: to.x + x * cos + y * sin,
    y: to.y + y * cos - x * sin,
    normalX,
    normalY,
  };
}
