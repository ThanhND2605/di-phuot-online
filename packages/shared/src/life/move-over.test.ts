import { describe, expect, it } from 'vitest';
import {
  createTraffic,
  moveOverM,
  RIDER_BODY_RADIUS_M,
  stepTraffic,
  TERRAIN_CARVE,
} from '../index.ts';
import type { TrafficState, Vehicle } from '../index.ts';
import { lifeRules, straight } from './fixtures.ts';

const coach = { laneOffsetM: 1.6, halfWidthM: 1.2 };

describe('moveOverM', () => {
  it('leaves room beside a rider near the middle, seen from the vehicle', () => {
    for (const riderM of [0, 0.2, 0.4]) {
      const innerEdgeM = coach.laneOffsetM + moveOverM(coach, riderM) - coach.halfWidthM;
      expect(innerEdgeM - riderM - RIDER_BODY_RADIUS_M).toBeGreaterThan(0.2);
    }
    expect(moveOverM(coach, -1.6)).toBe(0);
  });

  it('never leaves the asphalt, and does not yield to somebody on its own verge', () => {
    for (let riderM = -3; riderM <= 3; riderM += 0.05) {
      const asideM = moveOverM(coach, riderM);
      expect(asideM).toBeGreaterThanOrEqual(0);
      expect(coach.laneOffsetM + asideM + coach.halfWidthM).toBeLessThanOrEqual(
        TERRAIN_CARVE.halfWidthM + 1e-9,
      );
    }
    expect(moveOverM(coach, 1.7)).toBe(0);
    expect(moveOverM({ ...coach, halfWidthM: 2 }, 0)).toBe(0);
  });

  it('keeps a lorry rolling past a rider near the middle, and still stops for one in its lane', () => {
    const start: Vehicle = {
      id: 1,
      kind: 'truck',
      segmentId: 'thang',
      distM: 1100,
      dir: -1,
      speedMps: 7,
      flashing: false,
    };
    const distMAfter20S = (riderLateralM: number) => {
      let state: TrafficState = { ...createTraffic(1), vehicles: [start] };
      for (let i = 0; i < 200; i++)
        state = stepTraffic(state, {
          network: straight,
          rider: { segmentId: 'thang', distM: 1000, dir: 1 },
          dtS: 0.1,
          density: 0,
          vehicles: lifeRules.vehicles,
          holds: [],
          riderLateralM,
        });
      return state.vehicles[0]?.distM;
    };
    expect(distMAfter20S(0)).toBeCloseTo(1100 - 7 * 20, 0);
    expect(distMAfter20S(-0.4)).toBeCloseTo(1100 - 7 * 20, 0);
    expect(distMAfter20S(-1.2)).toBeGreaterThan(1003);
  });
});
