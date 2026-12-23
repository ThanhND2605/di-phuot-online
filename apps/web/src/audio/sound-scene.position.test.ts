import { expect, it } from 'vitest';
import { haGiangNetwork, haGiangRoute, haGiangSoundZones, haGiangWater } from '@phuot/content';
import { initSteerRide, zoneWeights } from '@phuot/shared';
import { buildSoundScene, type RideSoundState } from './sound-scene';

const ride: RideSoundState = {
  role: 'driver',
  crashed: false,
  rescuing: false,
  fuelL: 1,
  speedMps: 0,
  maxSpeedMps: 20,
  throttle: 0,
  brake: 0,
  travelGrade: 0,
  surface: 'road',
  lateralM: 0,
  roadHalfWidthM: 3,
  raining: false,
  clockMin: 720,
};

it('uses authored zones on main and branch segments for both driver and passenger', () => {
  for (const zone of haGiangSoundZones) {
    const position = initSteerRide(haGiangNetwork, {
      segmentId: zone.segmentId,
      distM: (zone.fromM + zone.toM) / 2,
      dir: 1,
      lateralM: 0,
      speedMps: 0,
      odometerM: 0,
      leanRad: 0,
    });
    const expected = zoneWeights(haGiangSoundZones, position.segmentId, position.distM);
    expect(expected[zone.kind]).toBe(1);
    expect(buildSoundScene(ride, position).zones).toEqual(expected);
    expect(buildSoundScene({ ...ride, role: 'passenger' }, position).zones).toEqual(expected);
  }
});

it('queries river banks in the same route-origin x/y as the bike, including a passenger pose', () => {
  expect(haGiangNetwork.origin).toEqual(haGiangRoute.origin);
  expect(haGiangWater.routeId).toBe(haGiangRoute.id);
  const river = haGiangWater.rivers[0];
  const point = river?.points[0];
  if (!river || !point) throw new Error('Missing real river point');
  // A passenger can be off the local road while following a remote rider.
  const position = { segmentId: haGiangRoute.id, distM: 0, x: point.x, y: point.y };
  expect(buildSoundScene({ ...ride, role: 'passenger' }, position).riverDistM).toBe(0);
  let near = 0;
  let far = 0;
  for (const segment of haGiangNetwork.segments) {
    for (let index = 0; index < segment.points.length; index += 200) {
      const point = segment.points[index];
      if (!point) throw new Error('Missing route point');
      const pose = initSteerRide(haGiangNetwork, {
        segmentId: segment.id,
        distM: point.distM,
        dir: -1,
        lateralM: 0,
        speedMps: 0,
        odometerM: 0,
        leanRad: 0,
      });
      // Independent unindexed point-to-segment distance oracle, subtracting bank width.
      let distance = Infinity;
      for (const river of haGiangWater.rivers) {
        for (let i = 1; i < river.points.length; i++) {
          const a = river.points[i - 1];
          const b = river.points[i];
          if (!a || !b) throw new Error('Missing river segment');
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const length2 = dx * dx + dy * dy;
          const t =
            length2 === 0
              ? 0
              : Math.max(0, Math.min(1, ((pose.x - a.x) * dx + (pose.y - a.y) * dy) / length2));
          distance = Math.min(
            distance,
            Math.max(
              0,
              Math.hypot(pose.x - a.x - t * dx, pose.y - a.y - t * dy) - river.widthM / 2,
            ),
          );
        }
      }
      const actual = buildSoundScene(ride, pose).riverDistM;
      if (distance > 200) {
        expect(actual).toBeNull();
        far++;
      } else {
        if (actual === null) throw new Error('Nearby river was silenced');
        expect(actual).toBeCloseTo(distance, 6);
        near++;
      }
      expect(buildSoundScene({ ...ride, role: 'passenger' }, pose).riverDistM).toBe(actual);
    }
  }
  expect(near).toBeGreaterThan(0);
  expect(far).toBeGreaterThan(0);
});
