import { describe, expect, it } from 'vitest';
import { followVehicle, roadAheadM, sampleRouteAt, vehicleStance } from '../index.ts';
import type { RoadNetwork, Vehicle, VehicleTrack } from '../index.ts';
import { fork, straight } from './fixtures.ts';

const lane = { laneOffsetM: 1.6 };
const axles = { frontAxleM: 2.1, rearAxleM: -1.9 };
const car = (segmentId: string, distM: number, dir: 1 | -1): Vehicle => ({
  id: 1,
  kind: 'truck',
  segmentId,
  distM,
  dir,
  speedMps: 4,
  flashing: false,
});
/** The straight road lifted by a height profile. */
const hilly = (elevAt: (distM: number) => number): RoadNetwork => ({
  ...straight,
  segments: straight.segments.map((segment) => ({
    ...segment,
    points: Array.from({ length: 3001 }, (_, distM) => ({
      ...sampleRouteAt(segment.points, distM),
      lat: 23,
      lon: 105,
      distM,
      elevM: elevAt(distM),
    })),
  })),
});
const stanceOf = (network: RoadNetwork, track: VehicleTrack) =>
  vehicleStance(
    roadAheadM(network, track, axles.frontAxleM),
    roadAheadM(network, track, axles.rearAxleM),
    axles,
  );
const stanceAt = (network: RoadNetwork, at: Vehicle) =>
  stanceOf(network, followVehicle(network, undefined, at, lane));

describe('vehicleStance', () => {
  it('lies flat on a flat road', () => {
    expect(stanceAt(straight, car('thang', 500, 1))).toEqual({ elevM: 0, pitchRad: 0 });
  });

  it('points its nose up when climbing and down when it drives the other way', () => {
    const slope = hilly((distM) => 0.2 * distM);
    const up = stanceAt(slope, car('thang', 500, 1));
    const down = stanceAt(slope, car('thang', 500, -1));
    expect(up.pitchRad).toBeCloseTo(Math.atan(0.2), 6);
    expect(down.pitchRad).toBeCloseTo(-Math.atan(0.2), 6);
    expect(up.elevM).toBeCloseTo(100, 6);
    expect(down.elevM).toBeCloseTo(100, 6);
  });

  it('keeps a survey spike from standing the lorry on its nose, and splits the error', () => {
    const cliff = hilly((distM) => 1.2 * distM);
    const { elevM, pitchRad } = stanceAt(cliff, car('thang', 500, 1));
    expect(Math.tan(pitchRad)).toBeGreaterThan(0.45);
    expect(Math.tan(pitchRad)).toBeLessThanOrEqual(0.5);
    const errorAt = (m: number) => elevM + Math.tan(pitchRad) * m - 1.2 * (500 + m);
    expect(errorAt(axles.frontAxleM)).toBeCloseTo(-errorAt(axles.rearAxleM), 6);
  });

  it('steepens steadily with the road', () => {
    const pitches = [0.1, 0.2, 0.25, 0.3, 0.4, 0.6, 1].map(
      (grade) =>
        stanceAt(
          hilly((distM) => grade * distM),
          car('thang', 500, 1),
        ).pitchRad,
    );
    for (const [i, pitch] of pitches.entries()) expect(pitch).toBeGreaterThan(pitches[i - 1] ?? 0);
  });

  it('puts each axle on its own road while turning', () => {
    // The branch climbs away from a level main road, so the front axle stays level.
    const climbing: RoadNetwork = {
      ...fork,
      segments: fork.segments.map((segment) =>
        segment.id === 'nhanh'
          ? { ...segment, points: segment.points.map((p) => ({ ...p, elevM: 0.1 * p.distM })) }
          : segment,
      ),
    };
    const before = stanceAt(climbing, car('nhanh', 1, -1));
    // Front axle past the junction at 0 m, rear axle 2.9 m up the branch.
    expect(before.pitchRad).toBeCloseTo(-Math.atan(0.29 / 4), 6);
    const start = followVehicle(climbing, undefined, car('nhanh', 1, -1), lane);
    const dir = start.turn?.exit.dir ?? 1;
    const after = followVehicle(climbing, start, car('chinh', 1000 + dir, dir), lane);
    // Rear axle 0.9 m short of the junction, still on the branch.
    expect(stanceOf(climbing, after).pitchRad).toBeCloseTo(-Math.atan(0.09 / 4), 6);
  });

  it('is finite at both ends of a road', () => {
    for (const at of [car('thang', 0, -1), car('thang', 3000, 1), car('thang', 0, 1)]) {
      const { elevM, pitchRad } = stanceAt(
        hilly((distM) => 0.1 * distM),
        at,
      );
      expect(Number.isFinite(elevM) && Number.isFinite(pitchRad)).toBe(true);
    }
  });
});
