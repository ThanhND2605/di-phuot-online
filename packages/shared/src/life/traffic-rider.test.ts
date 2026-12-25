import { describe, expect, it } from 'vitest';
import { createTraffic, haltVehicle, stepTraffic } from '../index.ts';
import type { TrafficContext, TrafficState, Vehicle } from '../index.ts';
import { fork, lifeRules, straight } from './fixtures.ts';

const truck = (over: Partial<Vehicle> = {}): Vehicle => ({
  id: 1,
  kind: 'truck',
  segmentId: 'thang',
  distM: 1200,
  dir: -1,
  speedMps: 7,
  flashing: false,
  ...over,
});
const context = (riderLateralM: number | undefined, over: Partial<TrafficContext> = {}) => ({
  network: straight,
  rider: { segmentId: 'thang', distM: 1000, dir: 1 as const },
  dtS: 0.1,
  density: 0,
  vehicles: lifeRules.vehicles,
  holds: [],
  ...(riderLateralM === undefined ? {} : { riderLateralM }),
  ...over,
});
function run(start: Vehicle | TrafficState, ctx: TrafficContext, seconds: number): TrafficState {
  let state: TrafficState =
    'vehicles' in start ? start : { ...createTraffic(1), vehicles: [start] };
  for (let i = 0; i < seconds * 10; i++) state = stepTraffic(state, ctx);
  return state;
}
const only = (state: TrafficState): Vehicle => {
  const vehicle = state.vehicles[0];
  if (!vehicle) throw new Error('The vehicle is gone');
  return vehicle;
};

describe('vehicles and the rider', () => {
  it('stop short of a rider standing in their lane, and wait', () => {
    // The oncoming lane is on the rider's left.
    const state = run(truck(), context(-1.6), 60);
    const { distM, speedMps } = only(state);
    expect(speedMps).toBe(0);
    expect(distM - 3).toBeGreaterThan(1001);
    expect(distM - 3).toBeLessThan(1012);
    // The way is free again.
    expect(only(run(state, context(1.6), 10)).distM).toBeLessThan(distM - 20);
  });

  it('do not slow down for a rider in the other lane or on the verge', () => {
    for (const lateralM of [1.6, 0.9, 6, -8, undefined]) {
      const free = only(run(truck(), context(lateralM), 20));
      expect(free.distM).toBeCloseTo(1200 - 7 * 20, 0);
    }
  });

  it('see the lane from their own side when the rider travels the same way', () => {
    const sameWay = (lateralM: number) =>
      context(lateralM, { rider: { segmentId: 'thang', distM: 1000, dir: -1 } });
    expect(only(run(truck(), sameWay(1.6), 60)).speedMps).toBe(0);
    expect(only(run(truck(), sameWay(-1.6), 20)).speedMps).toBeCloseTo(7);
  });

  it('see a rider who stands beyond the junction', () => {
    // From the branch the straightest way is south along the main road.
    const { distM, segmentId, speedMps } = only(
      run(
        truck({ segmentId: 'nhanh', distM: 60 }),
        context(-1.6, { network: fork, rider: { segmentId: 'chinh', distM: 985, dir: 1 } }),
        60,
      ),
    );
    expect(speedMps).toBe(0);
    if (segmentId === 'chinh') expect(distM - 985).toBeGreaterThan(3.3);
  });

  it('stand still at once after a crash, and only the one that crashed', () => {
    const state = {
      ...createTraffic(1),
      vehicles: [truck(), truck({ id: 2, distM: 1300, kind: 'motorbike' })],
    };
    const halted = haltVehicle(state, 1);
    expect(halted.vehicles.map(({ id, speedMps }) => [id, speedMps])).toEqual([
      [1, 0],
      [2, 7],
    ]);
    expect(state.vehicles[0]?.speedMps).toBe(7);
    expect(haltVehicle(state, 99)).toEqual(state);
    expect(only(run(halted, context(1.6), 10)).distM).toBeLessThan(1180);
  });

  it('reject a broken lane position', () => {
    expect(() => stepTraffic(createTraffic(1), context(NaN))).toThrow(RangeError);
  });
});
