import { describe, expect, it } from 'vitest';
import { haGiangNetwork } from '@phuot/content';
import { sampleRouteAt, type FinishedTrip, type TripJournal } from '@phuot/shared';
import { journalView, MAP_HEIGHT, MAP_WIDTH, overlaps, simplify } from './journal-view';

function trip(journal?: TripJournal, odometerM = 165600): FinishedTrip {
  return {
    tripId: 'journal-unit',
    finishedAt: 1700000000000,
    group: false,
    endedByCliff: false,
    stranded: false,
    titles: [],
    difficultyId: 'phuot',
    bikeId: 'wave',
    helpedQuestIds: [],
    seasonId: 'tam-giac-mach',
    stats: {
      startClockMin: 420,
      breakdowns: 2,
      playS: 3700,
      finished: true,
      finishKind: 'bus',
      ...(journal ? { journal } : {}),
    },
    sim: { clockMin: 3400, odometerM, moneyVnd: 1250000 },
  };
}
const leg = (fromM: number, toM: number, segmentId = 'ha-giang') => ({ segmentId, fromM, toM });
const full = trip({
  legs: [leg(0, 165600)],
  falls: 2,
  worstFall: { kind: 'scrape', segmentId: 'ha-giang', distM: 112000 },
});

describe('journalView', () => {
  it('keeps the shared summary, calendar days, fall facts, endpoints and actual elevation', () => {
    const view = journalView(full, haGiangNetwork);
    expect(view.summary).toMatchObject({
      distanceKm: 165.6,
      breakdowns: 2,
      moneyVnd: 1250000,
      days: 2,
      hours: 1,
      minutes: 40,
      playMinutes: 62,
    });
    expect(view.days).toBe(3);
    expect(view.coverage).toBe('full');
    expect(view.falls).toEqual({ count: 2, atLeast: false, worst: full.stats.journal!.worstFall });
    expect(view.origin.stopId).toBe('tp-ha-giang');
    expect(view.end?.stopId).toBe('meo-vac');
    const meoVac = view.stops.find((stop) => stop.id === 'meo-vac')!.point;
    expect(Math.hypot(view.pin!.x - meoVac.x, view.pin!.y - meoVac.y)).toBeLessThan(2);
    expect(view.high!.elevM).toBeGreaterThan(1000);
    const main = haGiangNetwork.segments[0]!;
    const heights = Array.from(
      { length: Math.ceil(165600 / 250) },
      (_, i) => sampleRouteAt(main.points, i * 250).elevM,
    );
    heights.push(sampleRouteAt(main.points, 165600).elevM);
    expect(view.high!.elevM).toBe(Math.round(Math.max(...heights)));
  });

  it('does not claim zero falls when the first half is missing', () => {
    const view = journalView(trip({ legs: [leg(80000, 165600)], falls: 0 }), haGiangNetwork);
    expect(view.coverage).toBe('partial');
    expect(view.falls).toBeUndefined();
    expect(view.ridden).toHaveLength(1);
  });

  it('reports a lower bound when some falls and part of the ride were recorded', () => {
    expect(
      journalView(trip({ legs: [leg(80000, 165600)], falls: 1 }), haGiangNetwork).falls,
    ).toEqual({ count: 1, atLeast: true });
  });

  it('shows the network without making up a route or elevation for an old trip', () => {
    const view = journalView(trip(), haGiangNetwork);
    expect(view.roads).toHaveLength(haGiangNetwork.segments.length);
    expect(view.ridden).toEqual([]);
    expect(view.replay).toEqual([]);
    expect(view.profile).toEqual([]);
    expect(view.high).toBeUndefined();
    expect(view.falls).toBeUndefined();
    expect(view.coverage).toBe('none');
  });

  it('never joins disconnected pieces, even on the same segment, and replays reversals in order', () => {
    const view = journalView(
      trip(
        { legs: [leg(1000, 2000), leg(6000, 5000), leg(100, 800, 'lung-cu-cot-co')], falls: 0 },
        2700,
      ),
      haGiangNetwork,
    );
    expect(view.ridden).toHaveLength(3);
    expect(view.ridden.every((p) => p.d.split('M').length === 2)).toBe(true);
    expect(view.replay).toHaveLength(3);
    expect(view.replay[1]!.d).not.toBe(view.ridden[1]!.d);
    expect(view.replay[0]!.delay).toBe(0);
    expect(view.replay[1]!.delay).toBeCloseTo((1000 / 2700) * 3);
    expect(view.replay.reduce((sum, p) => sum + p.duration, 0)).toBeCloseTo(3);
    expect(view.profile.length).toBeGreaterThan(1);
  });

  it('pins a cliff ending at the last recorded position, not the earlier worst fall', () => {
    const cliff = trip(
      {
        legs: [leg(0, 500)],
        falls: 2,
        worstFall: { kind: 'cliff', segmentId: 'ha-giang', distM: 200 },
      },
      500,
    );
    cliff.endedByCliff = true;
    const view = journalView(cliff, haGiangNetwork);
    expect(view.end?.distM).toBe(500);
    expect(view.falls?.worst?.kind).toBe('cliff');
    const oldCliff = { ...cliff, stats: { ...cliff.stats, journal: undefined } };
    expect(journalView(oldCliff, haGiangNetwork).pin).toBeUndefined();
  });

  it('pins a completed loop in Ha Giang even if the last 50 metres were not recorded', () => {
    const loop = {
      ...full,
      stats: {
        ...full.stats,
        finishKind: 'loop' as const,
        journal: { legs: [leg(0, 165600), leg(0, 137150, 'vong-du-gia'), leg(4000, 50)], falls: 0 },
      },
    };
    const view = journalView(loop, haGiangNetwork);
    expect(view.end?.stopId).toBe('tp-ha-giang');
    expect(view.ridden).toHaveLength(2);
    expect(view.replay).toHaveLength(3);
  });

  it.each([
    full,
    trip({ legs: [leg(0, 50)], falls: 0 }, 50),
    trip(),
    { ...full, stats: { ...full.stats, finishKind: 'loop' as const } },
  ])(
    'keeps labels apart and inside the page, with Vietnamese and longer English names',
    (input) => {
      for (const suffix of [', để dành', ', for later']) {
        const names = Object.fromEntries(
          haGiangNetwork.segments.flatMap((s) => s.stops.map((p) => [p.id, p.name + suffix])),
        );
        const view = journalView(input, haGiangNetwork, names);
        for (const [i, stop] of view.stops.entries()) {
          expect(stop.box.x).toBeGreaterThanOrEqual(0);
          expect(stop.box.y).toBeGreaterThanOrEqual(0);
          expect(stop.box.x + stop.box.width).toBeLessThanOrEqual(MAP_WIDTH);
          expect(stop.box.y + stop.box.height).toBeLessThanOrEqual(MAP_HEIGHT);
          for (const other of view.stops.slice(i + 1))
            expect(overlaps(stop.box, other.box)).toBe(false);
        }
      }
    },
  );

  it('reduces the network geometry substantially without moving path endpoints', () => {
    const view = journalView(full, haGiangNetwork);
    const source = haGiangNetwork.segments.reduce((n, s) => n + s.points.length, 0);
    const vertices = view.roads.reduce((n, p) => n + p.d.split('L').length, 0);
    expect(vertices).toBeLessThan(source / 8);
    const points = [
      { x: 0, y: 0 },
      { x: 1, y: 0.01 },
      { x: 2, y: 0 },
      { x: 3, y: 5 },
      { x: 4, y: 0 },
    ];
    expect(simplify(points)).toEqual([points[0], points[2], points[3], points[4]]);
  });

  it('does not mutate the saved trip or road network', () => {
    const before = JSON.stringify(full);
    const road = JSON.stringify(haGiangNetwork);
    journalView(full, haGiangNetwork);
    expect(JSON.stringify(full)).toBe(before);
    expect(JSON.stringify(haGiangNetwork)).toBe(road);
  });
});
