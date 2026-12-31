import { describe, expect, it } from 'vitest';
import { haGiangNetwork } from '@phuot/content';
import { sampleRouteAt, type FinishedTrip } from '@phuot/shared';
import { crossesLabel, journalView, overlaps } from './journal-view';

const short = (distance: number): FinishedTrip => ({
  tripId: 'short',
  finishedAt: 1,
  group: false,
  endedByCliff: true,
  stranded: false,
  titles: [],
  difficultyId: 'phuot',
  bikeId: 'wave',
  helpedQuestIds: [],
  stats: {
    finished: true,
    startClockMin: 420,
    playS: 10,
    breakdowns: 0,
    journal: { legs: [{ segmentId: 'ha-giang', fromM: 0, toM: distance }], falls: 0 },
  },
  sim: { clockMin: 430, odometerM: distance, moneyVnd: 0 },
});
describe('short, nearly flat trips', () => {
  it.each([100, 250, 500])(
    'keeps %i metres low on the profile without changing real elevations',
    (distance) => {
      const view = journalView(short(distance), haGiangNetwork);
      const road = haGiangNetwork.segments.find((segment) => segment.id === 'ha-giang')!;
      const heights = [
        sampleRouteAt(road.points, 0).elevM,
        sampleRouteAt(road.points, distance).elevM,
      ];
      if (distance > 250) heights.push(sampleRouteAt(road.points, 250).elevM);
      expect(view.high!.elevM).toBe(Math.round(Math.max(...heights)));
      expect(view.high!.y).toBeGreaterThan(32);
      expect(view.high!.y).toBeLessThanOrEqual(48);
    },
  );
  it.each(['vi', 'en'])('keeps future stop labels separate in %s', (locale) => {
    const labels =
      locale === 'vi'
        ? { 'yen-minh': 'Yên Minh, để dành', 'cong-troi-quan-ba': 'Quản Bạ, để dành' }
        : { 'yen-minh': 'Yen Minh, for later', 'cong-troi-quan-ba': 'Quan Ba, for later' };
    const view = journalView(short(100), haGiangNetwork, labels);
    for (const stop of view.stops.filter((stop) => stop.id in labels)) {
      expect(stop.lines).toHaveLength(2);
      const gap = Math.hypot(
        Math.max(stop.box.x - stop.point.x, stop.point.x - stop.box.x - stop.box.width, 0),
        Math.max(stop.box.y - stop.point.y, stop.point.y - stop.box.y - stop.box.height, 0),
      );
      expect(gap).toBeLessThanOrEqual(50);
    }
    for (const label of view.stops)
      for (const other of view.stops)
        if (other !== label) expect(overlaps(label.box, other.box)).toBe(false);
  });
  it('still draws a full journal that rode the whole road back and forth', () => {
    const trip = short(100);
    trip.stats.journal!.legs = Array.from({ length: 300 }, (_, index) => ({
      segmentId: 'ha-giang',
      fromM: index % 2 ? 165_550 : 50,
      toM: index % 2 ? 50 : 165_550,
    }));
    const view = journalView(trip, haGiangNetwork);
    expect(view.profile).toHaveLength(1);
    expect(view.high!.elevM).toBeGreaterThan(1400);
  });
  it('recognizes crossing and parallel roads when choosing label positions', () => {
    const box = { x: 10, y: 10, width: 20, height: 10 };
    expect(crossesLabel({ x: 0, y: 15 }, { x: 40, y: 15 }, box)).toBe(true);
    expect(crossesLabel({ x: 0, y: 9 }, { x: 40, y: 9 }, box)).toBe(false);
    expect(crossesLabel({ x: 20, y: 0 }, { x: 20, y: 40 }, box)).toBe(true);
    expect(crossesLabel({ x: 9, y: 0 }, { x: 9, y: 40 }, box)).toBe(false);
  });
});
