import { describe, expect, it } from 'vitest';
import { NetworkRender, sampleRouteAt } from '../index.ts';
import { fork, straight } from '../life/fixtures.ts';
import type { RoadNetwork } from '../index.ts';

const LIFT_M = 0.15;
const raised: RoadNetwork = {
  ...fork,
  segments: fork.segments.map((segment) => ({
    ...segment,
    points: segment.points.map((point) => ({ ...point, elevM: 40 })),
  })),
};

describe('junctionHeightAt', () => {
  it('gives the lifted height of a level junction and nothing elsewhere', () => {
    const render = new NetworkRender(raised);
    expect(render.junctionHeightAt(0, 1000)).toBeCloseTo(40 + LIFT_M, 4);
    expect(render.junctionHeightAt(1.6, 1010)).toBeCloseTo(40 + LIFT_M, 4);
    expect(render.junctionHeightAt(0, 700)).toBeUndefined();
    expect(render.junctionHeightAt(-60, 1000)).toBeUndefined();
    expect(new NetworkRender(straight).junctionHeightAt(0, 1000)).toBeUndefined();
  });

  it('spans a dip between the gates instead of following the surveyed line', () => {
    const dipped: RoadNetwork = {
      ...fork,
      segments: fork.segments.map((segment) =>
        segment.id === 'chinh'
          ? {
              ...segment,
              points: [0, 970, 1000, 1030, 2000].map((distM) => ({
                ...sampleRouteAt(segment.points, distM),
                lat: 23,
                lon: 105,
                distM,
                elevM: distM === 1000 ? -3 : 0,
              })),
            }
          : segment,
      ),
    };
    const height = new NetworkRender(dipped).junctionHeightAt(0, 1000);
    expect(height).toBeGreaterThan(-1.5);
    expect(height).toBeLessThan(0.2);
  });
});
