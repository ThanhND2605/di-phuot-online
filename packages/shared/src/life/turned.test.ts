import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BIKE_RADIUS_M,
  NO_DODGE,
  RIDER_BODY_RADIUS_M,
  createTraffic,
  obstacleDistanceM,
  stepDodge,
  stepTraffic,
  vehicleContact,
} from '../index.ts';
import type {
  Dodge,
  DodgeInput,
  RoadNetwork,
  TrafficState,
  VehicleContactInput,
} from '../index.ts';
import { hairpin, lifeRules } from './fixtures.ts';

// Real roads run in every direction, while tests are easiest to read along north. These turn and
// move the whole scene: what happens must turn and move with it.
interface Turn {
  rad: number;
  x: number;
  y: number;
}
interface XY {
  x: number;
  y: number;
}
/** Never a round number: exactly on an edge, rounding alone would decide. */
const real = (min: number, max: number) =>
  fc.integer({ min: 0, max: 5000 }).map((n) => min + ((max - min) * (n + 0.377)) / 5001);
const turns = fc.record({ rad: real(-3.1, 3.1), x: real(-900, 900), y: real(-900, 900) });
const vector = ({ x, y }: XY, { rad }: Turn): XY => ({
  x: x * Math.cos(rad) + y * Math.sin(rad),
  y: y * Math.cos(rad) - x * Math.sin(rad),
});
const place = (at: XY, turn: Turn): XY => {
  const { x, y } = vector(at, turn);
  return { x: x + turn.x, y: y + turn.y };
};
const places = { x: real(-4, 4), y: real(-9, 9) };

describe('vehicleContact in every direction', () => {
  const spots = fc.record({ ...places, headingRad: real(-3.1, 3.1) });
  const scenes = fc.record({
    rider: fc.record({
      from: fc.record(places),
      to: fc.record(places),
      headingRad: real(-3.1, 3.1),
      speedMps: real(0, 16),
    }),
    vehicle: fc.record({
      from: spots,
      to: spots,
      speedMps: real(0, 12),
      halfWidthM: real(0.4, 1.2),
      halfLengthM: real(1, 4.5),
    }),
  });

  it('turns with the scene and always leaves the two apart', () => {
    let hits = 0;
    fc.assert(
      fc.property(scenes, turns, ({ rider, vehicle }: VehicleContactInput, turn) => {
        const spot = (at: XY & { headingRad: number }) => ({
          ...place(at, turn),
          headingRad: at.headingRad + turn.rad,
        });
        const plain = vehicleContact({ rider, vehicle });
        const turned = vehicleContact({
          rider: {
            ...rider,
            from: place(rider.from, turn),
            to: place(rider.to, turn),
            headingRad: rider.headingRad + turn.rad,
          },
          vehicle: { ...vehicle, from: spot(vehicle.from), to: spot(vehicle.to) },
        });
        expect(turned === null).toBe(plain === null);
        if (!plain || !turned) return;
        hits++;
        const at = place(plain, turn);
        const normal = vector({ x: plain.normalX, y: plain.normalY }, turn);
        expect(turned.x).toBeCloseTo(at.x, 5);
        expect(turned.y).toBeCloseTo(at.y, 5);
        expect(turned.normalX).toBeCloseTo(normal.x, 5);
        expect(turned.normalY).toBeCloseTo(normal.y, 5);
        expect(turned.impactMps).toBeCloseTo(plain.impactMps, 5);
        expect(Math.hypot(plain.normalX, plain.normalY)).toBeCloseTo(1, 6);
        const { halfWidthM, halfLengthM, to } = vehicle;
        const box = { shape: 'box', kind: 'rock', ...to, halfWidthM, halfLengthM } as const;
        const gapM = obstacleDistanceM(box, plain.x, plain.y);
        expect(gapM).toBeGreaterThanOrEqual(RIDER_BODY_RADIUS_M - 1e-6);
        expect(gapM).toBeLessThan(RIDER_BODY_RADIUS_M + 0.1);
      }),
      { numRuns: 1500, seed: 36 },
    );
    expect(hits).toBeGreaterThan(200);
  });

  it('pushes a rider who already touches out by the nearest side', () => {
    const vehicle = {
      from: { x: 0, y: 0, headingRad: 0 },
      to: { x: 0, y: 0, headingRad: 0 },
      speedMps: 0,
      halfWidthM: 1,
      halfLengthM: 3,
    };
    for (const side of [1, -1]) {
      const from = { x: side * 1.2, y: 0.5 };
      const hit = vehicleContact({
        rider: { from, to: { x: 0, y: 0.5 }, headingRad: (-side * Math.PI) / 2, speedMps: 5 },
        vehicle,
      });
      expect(hit?.normalX).toBeCloseTo(side);
      expect(hit?.normalY).toBeCloseTo(0);
      expect(hit?.x).toBeCloseTo(side * 1.37);
      expect(hit?.y).toBeCloseTo(0.5);
      expect(hit?.impactMps).toBeCloseTo(5);
    }
  });
});

describe('stepDodge in every direction', () => {
  it('turns with the scene', () => {
    let moves = 0;
    fc.assert(
      fc.property(
        fc.record(places),
        real(0.2, 1.2),
        fc.record({ dx: real(-2, 2), dy: real(-2, 2) }),
        real(0.5, 40),
        fc.constantFrom(1 / 60, 0.1, 0.33),
        turns,
        (body, radiusM, dodge, speedMps, dtS, turn) => {
          const to = { x: 0, y: speedMps * dtS };
          const input: DodgeInput = {
            dtS,
            body: { ...body, radiusM },
            rider: { from: { x: 0, y: 0 }, to, headingRad: 0, speedMps },
          };
          const plain = stepDodge(dodge, input);
          const was = vector({ x: dodge.dx, y: dodge.dy }, turn);
          const turned = stepDodge(
            { dx: was.x, dy: was.y },
            {
              dtS,
              body: { ...place(body, turn), radiusM },
              rider: {
                from: place({ x: 0, y: 0 }, turn),
                to: place(to, turn),
                headingRad: turn.rad,
                speedMps,
              },
            },
          );
          const now = vector({ x: plain.dx, y: plain.dy }, turn);
          if (plain !== NO_DODGE) moves++;
          expect(turned.dx).toBeCloseTo(now.x, 5);
          expect(turned.dy).toBeCloseTo(now.y, 5);
        },
      ),
      { numRuns: 1500, seed: 36 },
    );
    expect(moves).toBeGreaterThan(200);
  });

  const north = (aheadM: number, speedMps: number, dtS = 0.1): DodgeInput['rider'] => ({
    from: { x: 0, y: -aheadM - speedMps * dtS },
    to: { x: 0, y: -aheadM },
    headingRad: 0,
    speedMps,
  });

  it('gets its warning 0.8 s before the bike arrives, not earlier', () => {
    const body = { x: 0.3, y: 0, radiusM: 0.4 };
    const reachM = 0.4 + BIKE_RADIUS_M;
    expect(stepDodge(NO_DODGE, { dtS: 0.1, body, rider: north(8.1 + reachM, 10) })).toBe(NO_DODGE);
    const { dx, dy } = stepDodge(NO_DODGE, { dtS: 0.1, body, rider: north(7.9 + reachM, 10) });
    expect(dx).toBeGreaterThan(0.2);
    expect(dx).toBeLessThanOrEqual(0.6);
    expect(dy).toBeCloseTo(0);
  });

  it('ends up clear of the bike, those further out a little further', () => {
    const finalX = (x: number) => {
      let dodge: Dodge = NO_DODGE;
      const body = { x, y: 0, radiusM: 0.4 };
      for (let y = 40; y > 1.2; y -= 1)
        dodge = stepDodge(dodge, { dtS: 0.1, body, rider: north(y, 10) });
      return x + dodge.dx;
    };
    const lineM = 0.4 + BIKE_RADIUS_M + 0.2;
    expect(finalX(0)).toBeCloseTo(lineM);
    expect(finalX(0.6)).toBeCloseTo(lineM + 0.3);
    expect(finalX(-0.6)).toBeCloseTo(-lineM - 0.3);
  });

  it('walks straight back at 1.4 m/s and is then at home again', () => {
    const body = { x: 0, y: 0, radiusM: 0.4 };
    const rider = north(-50, 10);
    const { dx, dy } = stepDodge({ dx: 0.6, dy: 0.8 }, { dtS: 0.1, body, rider });
    expect(dx).toBeCloseTo(0.6 * 0.86);
    expect(dy).toBeCloseTo(0.8 * 0.86);
    expect(stepDodge({ dx: 0, dy: 0.1 }, { dtS: 0.1, body, rider })).toBe(NO_DODGE);
  });

  it('is pushed straight away from a bike that stands still', () => {
    const at = { x: 0, y: 0 };
    const rider = { from: at, to: at, headingRad: 0, speedMps: 0 };
    const body = { x: 0.3, y: 0.4, radiusM: 0.4 };
    const { dx, dy } = stepDodge(NO_DODGE, { dtS: 0.1, body, rider });
    const clearM = 0.4 + BIKE_RADIUS_M;
    expect(body.x + dx).toBeCloseTo(0.6 * clearM);
    expect(body.y + dy).toBeCloseTo(0.8 * clearM);
  });
});

describe('stepTraffic in every direction', () => {
  it('drives the same whichever way the road runs', () => {
    const drive = (network: RoadNetwork) => {
      let state: TrafficState = {
        ...createTraffic(5),
        vehicles: [
          {
            id: 1000,
            kind: 'truck',
            segmentId: 'cua',
            distM: 760,
            dir: -1,
            speedMps: 7,
            flashing: false,
          },
        ],
      };
      const seen: string[] = [];
      for (let i = 0; i < 900; i++) {
        state = stepTraffic(state, {
          network,
          rider: { segmentId: 'cua', distM: 560 + i / 100, dir: 1 },
          dtS: 0.1,
          density: 1,
          vehicles: lifeRules.vehicles,
          holds: [],
        });
        for (const { id, kind, distM, speedMps, flashing } of state.vehicles)
          seen.push([id, kind, distM.toFixed(3), speedMps.toFixed(3), flashing].join(' '));
      }
      return seen;
    };
    const plain = drive(hairpin);
    expect(plain.some((line) => line.endsWith('true'))).toBe(true);
    for (const turn of [
      { rad: 1.1, x: 700, y: -400 },
      { rad: -2.3, x: -90, y: 850 },
    ]) {
      const segments = hairpin.segments.map((road) => ({
        ...road,
        points: road.points.map((point) => ({ ...point, ...place(point, turn) })),
      }));
      expect(drive({ ...hairpin, segments })).toEqual(plain);
    }
  });
});
