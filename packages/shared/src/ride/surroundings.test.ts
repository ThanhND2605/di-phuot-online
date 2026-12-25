import { describe, expect, it } from 'vitest';
import { CROSSING_NOTICE_M, autopilotSurroundings } from '../index.ts';
import type { NearVehicle, NetPos } from '../index.ts';
import { fork, straight } from '../life/fixtures.ts';

const rider: NetPos = { segmentId: 'thang', distM: 1000, dir: 1 };
const vehicle = (distM: number, dir: 1 | -1, over: Partial<NearVehicle> = {}): NearVehicle => ({
  at: { segmentId: 'thang', distM, dir },
  speedMps: 7,
  halfLengthM: 3,
  ...over,
});
const herd = (distM: number, segmentId = 'thang') => ({ segmentId, distM });

describe('autopilotSurroundings', () => {
  it('draws the line for a herd some 10 m before the animals, near enough to start them', () => {
    for (const dir of [1, -1] as const) {
      const at = 1000 + dir * 100;
      const { holds, oncomingM } = autopilotSurroundings(
        straight,
        { ...rider, dir },
        [herd(at), herd(1000 - dir * 50), herd(1000 + dir * 900)],
        [],
      );
      expect(oncomingM).toBeUndefined();
      expect(holds).toHaveLength(1);
      expect(holds[0]).toMatchObject({ speedMps: 0, cause: 'herd' });
      const beforeM = (at - (holds[0]?.distM ?? NaN)) * dir;
      expect(beforeM).toBeGreaterThan(10);
      expect(beforeM).toBeLessThan(CROSSING_NOTICE_M / 3);
    }
  });

  it('follows the tail of whoever drives ahead, and ignores whoever is behind', () => {
    const { holds, oncomingM } = autopilotSurroundings(
      straight,
      rider,
      [],
      [vehicle(1050, 1), vehicle(980, 1)],
    );
    expect(holds).toEqual([{ segmentId: 'thang', distM: 1042, speedMps: 7, cause: 'vehicle' }]);
    expect(oncomingM).toBeUndefined();
  });

  it('knows a vehicle parked at the end of the road from one that only stands', () => {
    const ahead = (distM: number, speedMps: number) =>
      autopilotSurroundings(
        straight,
        { ...rider, distM: 2900 },
        [],
        [vehicle(distM, 1, { speedMps })],
      ).holds.map(({ parked }) => parked);
    expect(ahead(2997, 0)).toEqual([true]);
    expect(ahead(2997, 5)).toEqual([undefined]);
    expect(ahead(2940, 0)).toEqual([undefined]);
  });

  it('measures to the nearest oncoming nose until the tail has passed', () => {
    const nearest = (...distsM: number[]) =>
      autopilotSurroundings(
        straight,
        rider,
        [],
        distsM.map((distM) => vehicle(distM, -1)),
      );
    expect(nearest(1150, 1060)).toEqual({ holds: [], oncomingM: 57 });
    expect(nearest(998)).toEqual({ holds: [], oncomingM: 0 });
    expect(nearest(990)).toEqual({ holds: [] });
  });

  it('sees herds and vehicles beyond a junction on the way that is chosen', () => {
    const from: NetPos = { segmentId: 'chinh', distM: 950, dir: 1 };
    const around = (branch: boolean) =>
      autopilotSurroundings(
        fork,
        from,
        [herd(60, 'nhanh'), herd(1100, 'chinh')],
        [vehicle(0, -1, { at: { segmentId: 'nhanh', distM: 120, dir: -1 } })],
        (exits) => exits.find(({ segmentId }) => (segmentId === 'nhanh') === branch),
      );
    expect(around(true).holds.map(({ segmentId }) => segmentId)).toEqual(['nhanh']);
    expect(around(true).oncomingM).toBeCloseTo(167);
    expect(around(false).holds.map(({ segmentId }) => segmentId)).toEqual(['chinh']);
    expect(around(false).oncomingM).toBeUndefined();
  });

  it('gives way at a junction: to everybody when turning off, else to those coming out', () => {
    const from: NetPos = { segmentId: 'chinh', distM: 900, dir: 1 };
    const waits = (at: NetPos, turnOff: boolean) =>
      autopilotSurroundings(fork, from, [], [vehicle(0, 1, { at })], (exits) =>
        exits.find(({ segmentId }) => (segmentId === 'nhanh') === turnOff),
      ).holds.some(({ segmentId, distM }) => segmentId === 'chinh' && distM === 988);
    const oncoming: NetPos = { segmentId: 'chinh', distM: 1040, dir: -1 };
    expect(waits(oncoming, true)).toBe(true);
    expect(waits(oncoming, false)).toBe(false);
    const out = (distM: number): NetPos => ({ segmentId: 'nhanh', distM, dir: -1 });
    expect(waits(out(15), false)).toBe(true);
    expect(waits(out(40), false)).toBe(false);
    expect(waits(out(40), true)).toBe(true);
    // Half through it still blocks the junction; driving away it does not.
    expect(waits({ ...oncoming, distM: 998 }, true)).toBe(true);
    expect(waits({ ...oncoming, distM: 980 }, true)).toBe(false);
    expect(waits({ segmentId: 'nhanh', distM: 30, dir: 1 }, true)).toBe(false);
    // Whoever drives ahead on the same road is followed, not given way to.
    expect(waits({ ...oncoming, distM: 960, dir: 1 }, true)).toBe(false);
  });
});
