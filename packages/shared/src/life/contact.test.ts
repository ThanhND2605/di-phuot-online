import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RIDER_BODY_RADIUS_M, obstacleDistanceM, vehicleContact } from '../index.ts';
import type { VehicleContactInput } from '../index.ts';

const NORTH = 0;
const SOUTH = Math.PI;
const coach = { halfWidthM: 1.2, halfLengthM: 4.5 };

/** Vehicle driving south past y = 0, rider going north; speeds are real metres per second. */
function meet(over: {
  riderX?: number;
  riderY?: [number, number];
  riderMps?: number;
  riderHeading?: number;
  vehicleX?: number;
  vehicleY?: [number, number];
  vehicleMps?: number;
  vehicleHeading?: number;
}): VehicleContactInput {
  const x = over.riderX ?? 0;
  const [y0, y1] = over.riderY ?? [-6, -4];
  const vx = over.vehicleX ?? 0;
  const [v0, v1] = over.vehicleY ?? [0.1, 0];
  const headingRad = over.vehicleHeading ?? SOUTH;
  return {
    rider: {
      from: { x, y: y0 },
      to: { x, y: y1 },
      headingRad: over.riderHeading ?? NORTH,
      speedMps: over.riderMps ?? 12,
    },
    vehicle: {
      from: { x: vx, y: v0, headingRad },
      to: { x: vx, y: v1, headingRad },
      speedMps: over.vehicleMps ?? 7,
      ...coach,
    },
  };
}

describe('vehicleContact', () => {
  it('adds up both speeds head-on, and only the rider counts against a standing vehicle', () => {
    expect(vehicleContact(meet({}))?.impactMps).toBeCloseTo(19);
    expect(vehicleContact(meet({ vehicleMps: 0, vehicleY: [0, 0] }))?.impactMps).toBeCloseTo(12);
  });

  it('counts only the difference when running into the back of a vehicle', () => {
    const hit = vehicleContact(meet({ vehicleHeading: NORTH, vehicleY: [0, 0.1] }));
    expect(hit?.impactMps).toBeCloseTo(5);
  });

  it('is hit by a vehicle even when standing still', () => {
    const hit = vehicleContact(meet({ riderMps: 0, riderY: [-4.8, -4.8], vehicleY: [0.3, 0] }));
    expect(hit?.impactMps).toBeCloseTo(7);
  });

  it('is a scrape when brushing along the side', () => {
    const angle = 0.1;
    const hit = vehicleContact({
      ...meet({ vehicleY: [0, 0], vehicleMps: 0 }),
      rider: {
        from: { x: 1.65, y: 0 },
        to: { x: 1.65 - 4 * Math.sin(angle), y: 4 * Math.cos(angle) },
        headingRad: -angle,
        speedMps: 12,
      },
    });
    expect(hit?.impactMps).toBeCloseTo(12 * Math.sin(angle));
  });

  it('lets the rider pass in the own lane, and even on the centre line', () => {
    for (const riderX of [0, 1, 1.7])
      expect(vehicleContact(meet({ riderX, vehicleX: -1.6, riderY: [-20, 20] }))).toBeNull();
  });

  it('never lets a fast rider jump through in one frame', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -3, max: 3, noNaN: true }),
        fc.double({ min: 0.5, max: 20, noNaN: true }),
        fc.double({ min: 0, max: 10, noNaN: true }),
        (riderX, stepM, vehicleStepM) => {
          let hits = 0;
          let y = -40;
          let v = 5;
          while (y < v + 20 && hits === 0) {
            const input = meet({ riderX, riderY: [y, y + stepM], vehicleY: [v, v - vehicleStepM] });
            if (vehicleContact(input)) hits++;
            y += stepM;
            v -= vehicleStepM;
          }
          const overlapM = coach.halfWidthM + RIDER_BODY_RADIUS_M - Math.abs(riderX);
          if (Math.abs(overlapM) > 1e-6) expect(hits).toBe(overlapM > 0 ? 1 : 0);
        },
      ),
    );
  });

  it('puts the rider down just outside the vehicle, on the side they came from', () => {
    for (const riderX of [-1, 0, 0.9]) {
      const input = meet({ riderX, riderY: [-10, 6] });
      const hit = vehicleContact(input);
      if (!hit) throw new Error('Missed the coach');
      const { to } = input.vehicle;
      const gapM = obstacleDistanceM({ shape: 'box', kind: 'rock', ...to, ...coach }, hit.x, hit.y);
      expect(gapM).toBeGreaterThanOrEqual(RIDER_BODY_RADIUS_M - 1e-6);
      expect(gapM).toBeLessThan(1);
      expect(hit.y).toBeLessThan(to.y);
    }
  });

  it('lets go of a rider who leaves, but not one who pushes on', () => {
    // Already touching the front bumper.
    const touching = -4.5 - RIDER_BODY_RADIUS_M + 0.05;
    const still = { vehicleMps: 0, vehicleY: [0, 0] as [number, number] };
    expect(
      vehicleContact(meet({ ...still, riderHeading: SOUTH, riderY: [touching, touching - 1] })),
    ).toBeNull();
    expect(
      vehicleContact(meet({ ...still, riderMps: 0, riderY: [touching, touching] })),
    ).toBeNull();
    expect(vehicleContact(meet({ ...still, riderY: [touching, touching + 1] }))).not.toBeNull();
  });

  it('rejects broken input', () => {
    expect(() => vehicleContact(meet({ riderX: NaN }))).toThrow(RangeError);
    expect(() => vehicleContact(meet({ riderMps: Infinity }))).toThrow(RangeError);
  });
});
