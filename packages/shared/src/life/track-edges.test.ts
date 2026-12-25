import { describe, expect, it } from 'vitest';
import { followVehicle, vehiclePose } from '../index.ts';
import type { RoadNetwork, Vehicle, VehiclePose } from '../index.ts';
import { fork, straight } from './fixtures.ts';

const lane = { laneOffsetM: 1.6 };
const car = (segmentId: string, distM: number, dir: 1 | -1, id = 1): Vehicle => ({
  id,
  kind: 'truck',
  segmentId,
  distM,
  dir,
  speedMps: 4,
  flashing: false,
});
const offM = (a: VehiclePose, b: VehiclePose): number => Math.hypot(a.x - b.x, a.y - b.y);
const turnRad = (a: VehiclePose, b: VehiclePose): number =>
  Math.abs(
    Math.atan2(Math.sin(a.headingRad - b.headingRad), Math.cos(a.headingRad - b.headingRad)),
  );

describe('followVehicle at the edges', () => {
  it('stays in its lane up to a dead end and stands there', () => {
    let track = followVehicle(straight, undefined, car('thang', 20, -1), lane);
    for (const distM of [10, 5, 1, 0, 0]) {
      const at = car('thang', distM, -1);
      track = followVehicle(straight, track, at, lane);
      expect(track.pose).toEqual(vehiclePose(straight, at, lane));
    }
  });

  it('keeps the plain lane for a vehicle first seen just after the junction', () => {
    // Nobody knows which road it came from, and it must not swerve later either.
    let track = followVehicle(fork, undefined, car('chinh', 1003, 1), lane);
    for (const distM of [1003, 1005, 1011, 1020]) {
      const at = car('chinh', distM, 1);
      track = followVehicle(fork, track, at, lane);
      expect(track.pose).toEqual(vehiclePose(fork, at, lane));
    }
  });

  it('is already on the curve when first seen just before the junction', () => {
    const driven = followVehicle(
      fork,
      followVehicle(fork, undefined, car('nhanh', 8, -1), lane),
      car('nhanh', 3, -1),
      lane,
    );
    const fresh = followVehicle(fork, undefined, car('nhanh', 3, -1), lane);
    expect(fresh.pose).toEqual(driven.pose);
    expect(offM(fresh.pose, vehiclePose(fork, car('nhanh', 3, -1), lane))).toBeGreaterThan(0.05);
  });

  it('lands on the curve when one long frame skips its first half', () => {
    const exit = car('chinh', 1000, -1);
    const far = followVehicle(fork, undefined, car('nhanh', 13, -1), lane);
    const near = followVehicle(fork, undefined, car('nhanh', 2, -1), lane);
    const dir = followVehicle(fork, near, { ...exit, distM: 997 }, lane).turn?.exit.dir ?? 1;
    const past = car('chinh', 1000 + 3 * dir, dir);
    expect(followVehicle(fork, far, past, lane).pose).toEqual(
      followVehicle(fork, near, past, lane).pose,
    );
    expect(
      offM(followVehicle(fork, far, past, lane).pose, vehiclePose(fork, past, lane)),
    ).toBeGreaterThan(0.05);
  });

  it('meets the plain lane at both ends of the curve', () => {
    const start = car('nhanh', 12, -1);
    const track = followVehicle(fork, undefined, start, lane);
    expect(offM(track.pose, vehiclePose(fork, start, lane))).toBeLessThan(1e-6);
    expect(turnRad(track.pose, vehiclePose(fork, start, lane))).toBeLessThan(1e-6);
    const dir = track.turn?.exit.dir ?? 1;
    const end = car('chinh', 1000 + 12 * dir, dir);
    const after = followVehicle(fork, track, end, lane);
    expect(offM(after.pose, vehiclePose(fork, end, lane))).toBeLessThan(1e-6);
    expect(turnRad(after.pose, vehiclePose(fork, end, lane))).toBeLessThan(1e-6);
  });

  it('fits two junctions that are closer together than two curves', () => {
    const point = (x: number, y: number, distM: number) => ({
      x,
      y,
      lat: 23,
      lon: 105,
      elevM: 0,
      distM,
    });
    const road = (id: string, points: ReturnType<typeof point>[]) => ({
      id,
      name: id,
      lengthM: points.at(-1)?.distM ?? 0,
      points,
      stops: [],
    });
    // vao joins noi, which is only 10 m long and joins ra.
    const close: RoadNetwork = {
      ...straight,
      segments: [
        road('vao', [point(0, 0, 0), point(0, 100, 100)]),
        road('noi', [point(0, 100, 0), point(7, 107, Math.hypot(7, 7))]),
        road('ra', [point(7, 107, 0), point(107, 107, 100)]),
      ],
      junctions: [
        {
          id: 'mot',
          attachments: [
            { segmentId: 'vao', distM: 100 },
            { segmentId: 'noi', distM: 0 },
          ],
        },
        {
          id: 'hai',
          attachments: [
            { segmentId: 'noi', distM: Math.hypot(7, 7) },
            { segmentId: 'ra', distM: 0 },
          ],
        },
      ],
    };
    const noiM = Math.hypot(7, 7);
    let track = followVehicle(close, undefined, car('vao', 80, 1), lane);
    for (let s = 80.25; s < 100 + noiM + 30; s += 0.25) {
      const at =
        s < 100
          ? car('vao', s, 1)
          : s < 100 + noiM
            ? car('noi', s - 100, 1)
            : car('ra', s - 100 - noiM, 1);
      const next = followVehicle(close, track, at, lane);
      expect(offM(next.pose, track.pose)).toBeLessThan(0.6);
      expect(turnRad(next.pose, track.pose)).toBeLessThan(0.15);
      track = next;
    }
  });
});
