import { describe, expect, it } from 'vitest';
import { createTraffic, followVehicle, stepTraffic, vehiclePose } from '../index.ts';
import type { NetPos, RoadNetwork, Vehicle, VehiclePose, VehicleTrack } from '../index.ts';
import { fork, hairpin, lifeRules, straight } from './fixtures.ts';

const angle = (rad: number): number => Math.abs(Math.atan2(Math.sin(rad), Math.cos(rad)));
const profileFor = (vehicle: Vehicle) => {
  const found = lifeRules.vehicles.find((v) => v.kind === vehicle.kind);
  if (!found) throw new Error(`Missing ${vehicle.kind}`);
  return found;
};
const truck = (over: Partial<Vehicle> = {}): Vehicle => ({
  id: 1,
  kind: 'truck',
  segmentId: 'nhanh',
  distM: 80,
  dir: -1,
  speedMps: 4,
  flashing: false,
  ...over,
});

interface Frame {
  vehicle: Vehicle;
  pose: VehiclePose;
  plain: VehiclePose;
}
function drive(network: RoadNetwork, start: Vehicle, seconds: number, dtS = 0.1): Frame[] {
  let state = { ...createTraffic(1), vehicles: [start] as readonly Vehicle[] };
  let track: VehicleTrack | undefined;
  const frames: Frame[] = [];
  const rider: NetPos = { segmentId: start.segmentId, distM: start.distM, dir: start.dir };
  for (let i = 0; i <= seconds / dtS; i++) {
    const vehicle = state.vehicles[0];
    if (!vehicle) break;
    const profile = profileFor(vehicle);
    track = followVehicle(network, track, vehicle, profile);
    frames.push({ vehicle, pose: track.pose, plain: vehiclePose(network, vehicle, profile) });
    state = stepTraffic(state, {
      network,
      rider,
      dtS,
      density: 0,
      vehicles: lifeRules.vehicles,
      holds: [],
    });
  }
  return frames;
}

/** Calls back for every pair of frames between which the vehicle rolled on. */
function eachMove(
  frames: Frame[],
  dtS: number,
  check: (move: { movedM: number; stepM: number; turnRad: number; slipRad: number }) => void,
) {
  for (const [i, to] of frames.entries()) {
    const from = frames[i - 1];
    const movedM = to.vehicle.speedMps * dtS;
    if (!from || movedM < 0.02) continue;
    const dx = to.pose.x - from.pose.x;
    const dy = to.pose.y - from.pose.y;
    check({
      movedM,
      stepM: Math.hypot(dx, dy),
      turnRad: angle(to.pose.headingRad - from.pose.headingRad),
      slipRad: angle(Math.atan2(dx, dy) - from.pose.headingRad),
    });
  }
}

describe('followVehicle', () => {
  it('is the plain pose on an open road, bends included', () => {
    const starts: [RoadNetwork, Vehicle][] = [
      [straight, truck({ segmentId: 'thang', distM: 1300 })],
      [hairpin, truck({ segmentId: 'cua', distM: 500, dir: 1 })],
      [hairpin, truck({ segmentId: 'cua', distM: 700, kind: 'motorbike' })],
    ];
    for (const [network, start] of starts) {
      const frames = drive(network, start, 30);
      expect(frames.length).toBeGreaterThan(100);
      for (const { pose, plain } of frames) {
        expect(pose.x).toBeCloseTo(plain.x);
        expect(pose.y).toBeCloseTo(plain.y);
        expect(angle(pose.headingRad - plain.headingRad)).toBeLessThan(0.001);
        expect(pose.elevM).toBeCloseTo(plain.elevM);
      }
    }
  });

  it.each(['motorbike', 'truck', 'coach'] as const)(
    'steers a %s through a junction without a jump, a spin or a skid',
    (kind) => {
      const frames = drive(fork, truck({ kind }), 60);
      expect(frames.at(-1)?.vehicle.segmentId).toBe('chinh');
      let moves = 0;
      eachMove(frames, 0.1, ({ movedM, stepM, turnRad, slipRad }) => {
        moves++;
        expect(stepM).toBeLessThan(1.5 * movedM + 0.01);
        expect(stepM).toBeGreaterThan(0.3 * movedM);
        expect(turnRad).toBeLessThan(0.5 * movedM + 0.01);
        expect(slipRad).toBeLessThan(0.35);
      });
      expect(moves).toBeGreaterThan(50);
    },
  );

  it('leaves the lane only close to the junction', () => {
    const frames = drive(fork, truck(), 60);
    let bent = 0;
    for (const { vehicle, pose, plain } of frames) {
      const fromJunctionM =
        vehicle.segmentId === 'nhanh' ? vehicle.distM : Math.abs(vehicle.distM - 1000);
      const offM = Math.hypot(pose.x - plain.x, pose.y - plain.y);
      if (offM > 0.05) bent++;
      if (fromJunctionM > 15) expect(offM).toBeLessThan(0.001);
      // Cutting the corner stays on the mouth of the junction.
      expect(offM).toBeLessThan(5);
    }
    expect(bent).toBeGreaterThan(5);
  });

  it('draws the same path whatever the frame rate', () => {
    const start = truck({ distM: 9 });
    const slow = drive(fork, start, 1.5, 0.5);
    const fast = drive(fork, start, 1.5, 0.05);
    for (const [i, { vehicle, pose }] of slow.entries()) {
      const twin = fast[i * 10];
      if (!twin) throw new Error('Missing frame');
      expect(twin.vehicle.segmentId).toBe(vehicle.segmentId);
      expect(Math.hypot(pose.x - twin.pose.x, pose.y - twin.pose.y)).toBeLessThan(0.6);
    }
  });

  it('does not move or turn while the vehicle stands in the junction', () => {
    const profile = profileFor(truck());
    const at = (distM: number) => truck({ distM });
    const near = followVehicle(fork, undefined, at(6), profile);
    const in1 = followVehicle(fork, near, at(3), profile);
    const in2 = followVehicle(fork, in1, { ...at(3), speedMps: 0 }, profile);
    expect(in2.pose).toEqual(in1.pose);
  });

  it('starts from the plain pose for another vehicle or after a jump, and never edits its input', () => {
    const profile = profileFor(truck());
    const track = followVehicle(fork, undefined, truck({ distM: 5 }), profile);
    const copy: unknown = JSON.parse(JSON.stringify(track));
    const far = truck({ segmentId: 'chinh', distM: 300 });
    for (const next of [{ ...far, id: 2 }, far]) {
      const { pose } = followVehicle(fork, track, next, profile);
      const plain = vehiclePose(fork, next, profile);
      expect(pose.x).toBeCloseTo(plain.x);
      expect(pose.y).toBeCloseTo(plain.y);
      expect(angle(pose.headingRad - plain.headingRad)).toBeLessThan(0.001);
    }
    expect(track).toEqual(copy);
  });
});
