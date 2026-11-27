import { describe, expect, it } from 'vitest';
import type { NetworkSegment, RoadNetwork } from '@phuot/shared';
import { isRemoteRiderActive, sampleRemoteRider } from './RemoteRiders';

function segment(id: string, x: number, y: number): NetworkSegment {
  return {
    id,
    name: id,
    lengthM: 5000,
    stops: [],
    points: [0, 5000].map((distM) => ({
      distM,
      x,
      y: y + distM,
      elevM: distM / 10,
      lat: 23,
      lon: 105,
    })),
  };
}
const network: RoadNetwork = {
  schemaVersion: 1,
  id: 'test-network',
  name: 'Network',
  attribution: ['OSM'],
  generatedAt: '2026-11-25T00:00:00Z',
  origin: { lat: 23, lon: 105 },
  segments: [segment('main', 0, 0), segment('near', 100, -2000), segment('far', 1600, -2000)],
  junctions: [],
};
const motion = { distM: 1000, lateralM: 0, speedMps: 10, leanRad: 0 };
const self = { segmentId: 'main', distM: 1000, dir: 1 as const };
const selfPoint = { x: 0, y: 1000 };

describe('network remote riders', () => {
  it('defaults legacy motion to the explicitly supplied main segment and forward direction', () => {
    const rider = sampleRemoteRider(network, 'main', motion)!;
    expect(rider.segmentId).toBe('main');
    expect(rider.point).toMatchObject({
      x: 0,
      y: 1000,
      elevM: 100,
      distM: 1000,
      headingRad: 0,
      grade: 0.1,
    });
  });

  it('selects branch geometry and reverses heading and grade with direction', () => {
    const rider = sampleRemoteRider(network, 'main', { ...motion, segmentId: 'near', dir: -1 })!;
    expect(rider.segmentId).toBe('near');
    expect(rider.point).toMatchObject({ x: 100, y: -1000, elevM: 100, distM: 1000, grade: -0.1 });
    expect(Math.abs(rider.point.headingRad)).toBeCloseTo(Math.PI);
  });

  it('uses the inclusive distance radius only for riders on the same segment', () => {
    for (const [distM, visible] of [
      [2500, true],
      [2501, false],
    ] as const) {
      const rider = sampleRemoteRider(network, 'main', { ...motion, distM })!;
      expect(isRemoteRiderActive(rider, self, selfPoint)).toBe(visible);
    }
  });

  it('uses XY for different segments even when their local distances differ greatly', () => {
    const near = sampleRemoteRider(network, 'main', { ...motion, segmentId: 'near', distM: 3000 })!;
    const far = sampleRemoteRider(network, 'main', { ...motion, segmentId: 'far' })!;
    expect(isRemoteRiderActive(near, self, selfPoint)).toBe(true);
    expect(isRemoteRiderActive(far, self, selfPoint)).toBe(false);
    const boundary = { ...near, point: { ...near.point, x: 1500, y: 1000 } };
    expect(isRemoteRiderActive(boundary, self, selfPoint)).toBe(true);
    expect(
      isRemoteRiderActive({ ...boundary, point: { ...boundary.point, x: 1501 } }, self, selfPoint),
    ).toBe(false);
  });

  it('hides unknown explicit segments instead of silently moving them onto main', () => {
    expect(sampleRemoteRider(network, 'main', { ...motion, segmentId: 'missing' })).toBeUndefined();
    expect(sampleRemoteRider(network, 'missing', motion)).toBeUndefined();
  });
});
