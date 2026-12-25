import { describe, expect, it } from 'vitest';
import {
  RIDE_ROAD_HALF_WIDTH_M,
  TRAFFIC_DESPAWN_M,
  TRAFFIC_MAX_VEHICLES,
  TRAFFIC_SPAWN_AHEAD_M,
  advance,
  createTraffic,
  stepTraffic,
  vehiclePose,
} from '../index.ts';
import type { NetPos, RoadNetwork, TrafficContext, TrafficState, Vehicle } from '../index.ts';
import { fork, hairpin, lifeRules, straight } from './fixtures.ts';

const context = (over: Partial<TrafficContext> = {}): TrafficContext => ({
  network: straight,
  rider: { segmentId: 'thang', distM: 1000, dir: 1 },
  dtS: 0.1,
  density: 1,
  vehicles: lifeRules.vehicles,
  holds: [],
  ...over,
});
const profileFor = (vehicle: Vehicle) => {
  const found = lifeRules.vehicles.find((v) => v.kind === vehicle.kind);
  if (!found) throw new Error(`Missing ${vehicle.kind}`);
  return found;
};
const truck = (over: Partial<Vehicle> = {}): Vehicle => ({
  id: 1,
  kind: 'truck',
  segmentId: 'thang',
  distM: 1300,
  dir: -1,
  speedMps: 7,
  flashing: false,
  ...over,
});
const withVehicles = (...vehicles: Vehicle[]): TrafficState => ({
  ...createTraffic(1),
  vehicles,
  nextId: 100,
});
const only = (state: TrafficState, id = 1): Vehicle => {
  const found = state.vehicles.find((v) => v.id === id);
  if (!found) throw new Error(`Vehicle ${id} is gone`);
  return found;
};

function ride(
  network: RoadNetwork,
  start: NetPos,
  seconds: number,
  riderMps: number,
  seed: number,
  check: (state: TrafficState, rider: NetPos, before: TrafficState) => void,
): TrafficState {
  let state = createTraffic(seed);
  let rider = start;
  for (let i = 0; i < seconds * 10; i++) {
    rider = advance(network, rider, riderMps * 0.1).pos;
    const before = state;
    state = stepTraffic(state, context({ network, rider }));
    check(state, rider, before);
  }
  return state;
}

describe('stepTraffic', () => {
  it('brings oncoming vehicles from beyond sight, never on top of the rider', () => {
    let spawned = 0;
    ride(
      straight,
      { segmentId: 'thang', distM: 500, dir: 1 },
      240,
      0,
      5,
      (state, rider, before) => {
        expect(state.vehicles.length).toBeLessThanOrEqual(TRAFFIC_MAX_VEHICLES);
        for (const vehicle of state.vehicles) {
          if (before.vehicles.some((v) => v.id === vehicle.id)) continue;
          spawned++;
          expect(vehicle.dir).toBe(-1);
          expect(vehicle.distM - rider.distM).toBeGreaterThan(TRAFFIC_SPAWN_AHEAD_M - 5);
          expect(vehicle.distM - rider.distM).toBeLessThanOrEqual(TRAFFIC_SPAWN_AHEAD_M);
        }
      },
    );
    // Sparse: roughly one every 12–40 s at full density.
    expect(spawned).toBeGreaterThanOrEqual(6);
    expect(spawned).toBeLessThanOrEqual(20);
  });

  it('is rarer when the road is quiet and silent at density 0', () => {
    const count = (density: number): number => {
      let state = createTraffic(9);
      const ids = new Set<number>();
      for (let i = 0; i < 6000; i++) {
        state = stepTraffic(state, context({ density }));
        for (const vehicle of state.vehicles) ids.add(vehicle.id);
      }
      return ids.size;
    };
    expect(count(0)).toBe(0);
    expect(count(0.2)).toBeGreaterThan(0);
    expect(count(0.2)).toBeLessThan(count(1) / 2);
  });

  it('shows all three kinds, mostly motorbikes', () => {
    const kinds: string[] = [];
    let state = createTraffic(2);
    const seen = new Set<number>();
    for (let i = 0; i < 60_000; i++) {
      state = stepTraffic(state, context());
      for (const vehicle of state.vehicles) {
        if (!seen.has(vehicle.id)) kinds.push(vehicle.kind);
        seen.add(vehicle.id);
      }
    }
    const of = (kind: string) => kinds.filter((k) => k === kind).length / kinds.length;
    expect(of('motorbike')).toBeGreaterThan(0.5);
    expect(of('truck')).toBeGreaterThan(of('coach'));
    expect(of('coach')).toBeGreaterThan(0);
  });

  it('is repeatable for one seed', () => {
    const go = () =>
      ride(straight, { segmentId: 'thang', distM: 0, dir: 1 }, 60, 10, 4, () => undefined);
    expect(go()).toEqual(go());
    expect(go().vehicles.length + go().nextId).toBeGreaterThan(0);
  });

  it('drives at its own calm pace on a straight', () => {
    let state = withVehicles(truck());
    for (let i = 0; i < 50; i++) state = stepTraffic(state, context({ density: 0 }));
    expect(only(state).distM).toBeCloseTo(1300 - 7 * 5, 1);
  });

  it('slows for a sharp bend', () => {
    let state = withVehicles(truck({ segmentId: 'cua', distM: 500, dir: 1 }));
    let slowest = Infinity;
    for (let i = 0; i < 400; i++) {
      state = stepTraffic(
        state,
        context({ network: hairpin, density: 0, rider: { segmentId: 'cua', distM: 560, dir: -1 } }),
      );
      const vehicle = state.vehicles[0];
      if (vehicle && vehicle.distM > 595 && vehicle.distM < 625) {
        slowest = Math.min(slowest, vehicle.speedMps);
      }
    }
    expect(slowest).toBeLessThan(7 * 0.7);
    expect(slowest).toBeGreaterThan(1);
  });

  it('flashes its lights only when a blind bend hides it from a rider close by', () => {
    const flashAt = (vehicleM: number, riderM: number, network = hairpin, segmentId = 'cua') =>
      only(
        stepTraffic(
          withVehicles(truck({ segmentId, distM: vehicleM })),
          context({ network, density: 0, rider: { segmentId, distM: riderM, dir: 1 } }),
        ),
      ).flashing;
    expect(flashAt(650, 580)).toBe(true);
    expect(flashAt(900, 580)).toBe(false);
    expect(flashAt(1070, 1000, straight, 'thang')).toBe(false);
    // Already past each other.
    expect(flashAt(580, 650)).toBe(false);
  });

  it('queues behind a slower vehicle instead of driving through it', () => {
    let state = withVehicles(
      truck({ id: 1, distM: 1250 }),
      truck({ id: 2, kind: 'motorbike', distM: 1290, speedMps: 10 }),
    );
    for (let i = 0; i < 400; i++) {
      state = stepTraffic(state, context({ density: 0 }));
      expect(only(state, 2).distM - only(state, 1).distM).toBeGreaterThanOrEqual(3 + 1 + 1);
    }
  });

  it('stops short of a herd on the road and drives on when it clears', () => {
    let state = withVehicles(truck());
    const holds = [{ segmentId: 'thang', distM: 1200 }];
    for (let i = 0; i < 600; i++) {
      state = stepTraffic(state, context({ density: 0, holds }));
      expect(only(state).distM - 3).toBeGreaterThanOrEqual(1200 + 4);
    }
    expect(only(state).speedMps).toBe(0);
    expect(only(state).distM).toBeLessThan(1230);
    for (let i = 0; i < 100; i++) state = stepTraffic(state, context({ density: 0 }));
    expect(only(state).distM).toBeLessThan(1190);
  });

  it('disappears far away and at the end of the road, never in front of the rider', () => {
    const far = stepTraffic(
      withVehicles(truck({ distM: 1000 + TRAFFIC_DESPAWN_M + 20 })),
      context({ density: 0 }),
    );
    expect(far.vehicles).toEqual([]);
    let state = withVehicles(truck({ distM: 20 }));
    for (let i = 0; i < 100; i++) {
      state = stepTraffic(
        state,
        context({ density: 0, rider: { segmentId: 'thang', distM: 300, dir: 1 } }),
      );
    }
    expect(state.vehicles).toEqual([]);
  });

  it('does not spawn past a dead end', () => {
    const rider: NetPos = { segmentId: 'thang', distM: 2900, dir: 1 };
    ride(straight, rider, 120, 0, 3, (state) => expect(state.vehicles).toEqual([]));
  });

  it('keeps vehicles from overlapping on bends and through a junction', () => {
    const starts: [RoadNetwork, NetPos][] = [
      [hairpin, { segmentId: 'cua', distM: 0, dir: 1 }],
      [fork, { segmentId: 'chinh', distM: 500, dir: 1 }],
      [fork, { segmentId: 'nhanh', distM: 800, dir: -1 }],
    ];
    let pairs = 0;
    for (const [network, start] of starts) {
      for (let seed = 1; seed <= 6; seed++) {
        ride(network, start, 180, 3, seed, (state) => {
          const poses = state.vehicles.map((v) => ({
            vehicle: v,
            profile: profileFor(v),
            pose: vehiclePose(network, v, profileFor(v)),
          }));
          for (const [i, a] of poses.entries()) {
            for (const b of poses.slice(i + 1)) {
              pairs++;
              const oncoming = Math.cos(a.pose.headingRad - b.pose.headingRad) < 0;
              const need = oncoming
                ? a.profile.halfWidthM + b.profile.halfWidthM
                : a.profile.halfLengthM + b.profile.halfLengthM;
              const gap = Math.hypot(a.pose.x - b.pose.x, a.pose.y - b.pose.y);
              expect(gap).toBeGreaterThanOrEqual(need - 1e-6);
            }
          }
        });
      }
    }
    expect(pairs).toBeGreaterThan(100);
  });

  it('treats a long pause as at most one second', () => {
    const paused = stepTraffic(withVehicles(truck()), context({ density: 0, dtS: 30 }));
    expect(only(paused).distM).toBeCloseTo(1293, 1);
  });

  it('rejects broken input', () => {
    const state = createTraffic(1);
    for (const dtS of [-1, NaN]) {
      expect(() => stepTraffic(state, context({ dtS }))).toThrow(RangeError);
    }
    for (const density of [-0.1, 1.1, NaN]) {
      expect(() => stepTraffic(state, context({ density }))).toThrow(RangeError);
    }
    expect(() => createTraffic(0.5)).toThrow(RangeError);
  });
});

describe('vehiclePose', () => {
  it('keeps to the right of its own direction, inside its half of the road', () => {
    for (const profile of lifeRules.vehicles) {
      const south = vehiclePose(straight, truck({ kind: profile.kind }), profile);
      expect(south.x).toBeCloseTo(-profile.laneOffsetM);
      expect(south.y).toBeCloseTo(1300);
      expect(Math.cos(south.headingRad)).toBeCloseTo(-1);
      const north = vehiclePose(straight, truck({ kind: profile.kind, dir: 1 }), profile);
      expect(north.x).toBeCloseTo(profile.laneOffsetM);
      expect(Math.cos(north.headingRad)).toBeCloseTo(1);
      expect(north.lateralM).toBe(profile.laneOffsetM);
      expect(Math.abs(north.x) - profile.halfWidthM).toBeGreaterThan(0);
      expect(Math.abs(north.x) + profile.halfWidthM).toBeLessThanOrEqual(RIDE_ROAD_HALF_WIDTH_M);
    }
  });
});
