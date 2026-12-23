import { describe, expect, it } from 'vitest';
import { directedSampleAt, type NetworkSegment, type RideMotion } from '@phuot/shared';
import { hornDistanceTo } from './horn-distance';

function segment(id: string, x: number, y: number): NetworkSegment {
  return {
    id,
    name: id,
    lengthM: 100,
    stops: [],
    points: [0, 100].map((distM) => ({
      x,
      y: y + distM,
      distM,
      elevM: 100,
      lat: 0,
      lon: 0,
    })),
  };
}
const segments = [segment('a', 0, 0), segment('b', 300, 400)];
const motion = (patch: Partial<RideMotion> = {}): RideMotion => ({
  segmentId: 'a',
  distM: 20,
  lateralM: 0,
  speedMps: 0,
  leanRad: 0,
  ...patch,
});
const friend = (patch: Partial<RideMotion> = {}) => ({ userId: 'peer', motion: motion(patch) });

describe('horn distance in world x/y', () => {
  it('uses interpolated friends rather than route distance or elevation', () => {
    const self = motion({ x: 10, y: 20, distM: 999 });
    expect(
      hornDistanceTo('peer', self, [friend({ x: 13, y: 24, segmentId: 'b', distM: 0 })], segments),
    ).toBe(5);
  });
  it('projects missing coordinates on each segment, never subtracting their distances', () => {
    expect(hornDistanceTo('peer', motion(), [friend({ segmentId: 'b' })], segments)).toBe(500);
    expect(hornDistanceTo('peer', motion(), [friend({ distM: 50 })], segments)).toBe(30);
  });
  it('projects partial x/y and applies lateral offset in travel direction', () => {
    const forward = hornDistanceTo(
      'peer',
      motion(),
      [friend({ x: 999, lateralM: 3, dir: 1 })],
      segments,
    );
    const backward = hornDistanceTo(
      'peer',
      motion(),
      [friend({ y: 999, lateralM: 3, dir: -1 })],
      segments,
    );
    expect(forward).toBeCloseTo(3);
    expect(backward).toBeCloseTo(3);
    const points = segments[0];
    if (!points) throw new Error('Missing segment');
    const projected = directedSampleAt(points.points, 20, -1);
    expect(
      hornDistanceTo(
        'peer',
        motion({ x: projected.x, y: projected.y }),
        [friend({ lateralM: 4, dir: -1 })],
        segments,
      ),
    ).toBeCloseTo(4);
  });
  it.each(['driver', 'passenger'])(
    'same bike %s is zero even without friend motion',
    (partnerId) => {
      expect(hornDistanceTo(partnerId, motion(), [], [], partnerId)).toBe(0);
    },
  );
  it('resolves a passenger absent from friends via their driver', () => {
    expect(
      hornDistanceTo(
        'passenger',
        motion({ x: 0, y: 0 }),
        [friend({ passengerId: 'passenger', x: 30, y: 40 })],
        segments,
      ),
    ).toBe(50);
  });
  it('returns null for unknown sender, segment or self position', () => {
    expect(hornDistanceTo('unknown', motion(), [friend()], segments)).toBeNull();
    expect(
      hornDistanceTo('peer', motion(), [friend({ segmentId: 'unknown' })], segments),
    ).toBeNull();
    expect(
      hornDistanceTo('peer', motion({ segmentId: 'unknown' }), [friend()], segments),
    ).toBeNull();
    expect(
      hornDistanceTo('peer', motion(), [friend({ segmentId: undefined })], segments),
    ).toBeNull();
    expect(hornDistanceTo('peer', motion(), [friend()], [])).toBeNull();
  });
  it.each([NaN, Infinity, -Infinity])('rejects non-finite geometry %s', (value) => {
    expect(hornDistanceTo('peer', motion(), [friend({ x: value, y: 0 })], segments)).toBeNull();
    expect(hornDistanceTo('peer', motion(), [friend({ distM: value })], segments)).toBeNull();
    expect(hornDistanceTo('peer', motion(), [friend({ lateralM: value })], segments)).toBeNull();
  });
});
