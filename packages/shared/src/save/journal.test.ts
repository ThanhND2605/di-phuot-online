import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  JOURNAL_JUMP_M,
  JOURNAL_MAX_LEGS,
  JOURNAL_STEP_M,
  recordFall,
  recordRide,
  TripJournalSchema,
  type FallKind,
  type TripJournal,
} from './journal.ts';
import { TripStatsSchema } from './schema.ts';
import { initTripStats, markFinished, recordStep } from './stats.ts';

// Acceptance tests for T39 6.1, written before the code.

const at = (distM: number, segmentId = 'main') => ({ segmentId, distM });
/** Rides through the given metres on one segment, in small steps like the game does. */
function rideTo(journal: TripJournal | undefined, from: number, to: number, segmentId = 'main') {
  const step = Math.sign(to - from) * 7;
  let next = journal;
  for (let distM = from; Math.abs(to - distM) > 7; distM += step)
    next = recordRide(next, at(distM, segmentId));
  return recordRide(next, at(to, segmentId));
}
const legs = (journal: TripJournal | undefined) => journal?.legs;

describe('the road ridden', () => {
  it('uses the agreed sizes', () => {
    expect([JOURNAL_STEP_M, JOURNAL_JUMP_M, JOURNAL_MAX_LEGS]).toEqual([50, 200, 300]);
  });

  it('opens a leg at the first place and extends it only every 50 m', () => {
    const start = recordRide(undefined, at(100.4));
    expect(start).toEqual({ legs: [{ segmentId: 'main', fromM: 100, toM: 100 }], falls: 0 });
    // Same object: the game calls this on every simulation step.
    expect(recordRide(start, at(149))).toBe(start);
    expect(legs(recordRide(start, at(150.2)))).toEqual([
      { segmentId: 'main', fromM: 100, toM: 150 },
    ]);
  });

  it('keeps one leg for one direction, both ways along the road', () => {
    expect(legs(rideTo(undefined, 0, 2000))).toEqual([{ segmentId: 'main', fromM: 0, toM: 2000 }]);
    const back = legs(rideTo(undefined, 5000, 3000));
    expect(back).toHaveLength(1);
    expect(back?.[0]).toMatchObject({ fromM: 5000 });
    expect(back![0]!.toM).toBeLessThan(3050);
    expect(back![0]!.toM).toBeGreaterThanOrEqual(3000);
  });

  it('starts a new leg after a real turn back, not after a wobble', () => {
    const out = recordRide(recordRide(undefined, at(900)), at(1000));
    expect(recordRide(out, at(960))).toBe(out);
    expect(legs(recordRide(out, at(950)))).toEqual([
      { segmentId: 'main', fromM: 900, toM: 1000 },
      { segmentId: 'main', fromM: 1000, toM: 950 },
    ]);
  });

  it('starts a new leg on every change of road, also back onto the same one', () => {
    let journal = recordRide(undefined, at(1000, 'main'));
    journal = recordRide(journal, at(3, 'loop'));
    journal = recordRide(journal, at(1001, 'main'));
    expect(legs(journal)).toEqual([
      { segmentId: 'main', fromM: 1000, toM: 1000 },
      { segmentId: 'loop', fromM: 3, toM: 3 },
      { segmentId: 'main', fromM: 1001, toM: 1001 },
    ]);
  });

  it('does not draw a road the rider was carried over, unless told they travelled it', () => {
    const start = recordRide(undefined, at(0));
    expect(legs(recordRide(start, at(201)))).toEqual([
      { segmentId: 'main', fromM: 0, toM: 0 },
      { segmentId: 'main', fromM: 201, toM: 201 },
    ]);
    expect(legs(recordRide(start, at(200)))).toHaveLength(1);
    // Fast travel covers the road in one step.
    expect(legs(recordRide(start, at(40_000), { continuous: true }))).toEqual([
      { segmentId: 'main', fromM: 0, toM: 40_000 },
    ]);
  });

  it.each([at(Number.NaN), at(Number.POSITIVE_INFINITY), at(-1), at(10, ''), at(10, 'Not a slug')])(
    'ignores a place that could not be saved: %o',
    (place) => {
      expect(recordRide(undefined, place)).toBeUndefined();
      const journal = recordRide(undefined, at(5));
      expect(recordRide(journal, place)).toBe(journal);
    },
  );

  it('stays small when someone rides back and forth all day, and drops the shortest legs', () => {
    let journal = rideTo(undefined, 0, 9000);
    for (let turn = 0; turn < 1000; turn++)
      journal = recordRide(journal, at(turn % 2 ? 9000 : 8900));
    journal = recordRide(journal, at(77, 'loop'));
    expect(journal!.legs.length).toBeLessThanOrEqual(JOURNAL_MAX_LEGS);
    expect(journal!.legs[0]).toMatchObject({ segmentId: 'main', fromM: 0 });
    expect(journal!.legs[0]!.toM).toBeGreaterThanOrEqual(8900);
    // Where the rider is now is never the one dropped, although it is the shortest.
    expect(journal!.legs.at(-1)).toEqual({ segmentId: 'loop', fromM: 77, toM: 77 });
    expect(JSON.stringify(journal).length).toBeLessThan(32_000);
  });
});

describe('falls', () => {
  it('counts every fall and remembers where the worst one was', () => {
    let journal = recordFall(undefined, at(10), 'light');
    expect(journal).toEqual({
      legs: [],
      falls: 1,
      worstFall: { kind: 'light', segmentId: 'main', distM: 10 },
    });
    journal = recordFall(journal, at(20.6), 'heavy');
    journal = recordFall(journal, at(30), 'scrape');
    // A tie keeps the first: that is the one people tell about.
    journal = recordFall(journal, at(40), 'heavy');
    expect(journal).toMatchObject({
      falls: 4,
      worstFall: { kind: 'heavy', segmentId: 'main', distM: 21 },
    });
    journal = recordFall(journal, at(50, 'loop'), 'cliff');
    expect(journal).toMatchObject({
      falls: 5,
      worstFall: { kind: 'cliff', segmentId: 'loop', distM: 50 },
    });
  });

  it('still counts a fall at a place that could not be saved', () => {
    const journal = recordFall(undefined, at(Number.NaN), 'heavy');
    expect(journal.falls).toBe(1);
    expect(journal.worstFall).toBeUndefined();
    expect(recordFall(journal, at(7), 'light').worstFall).toMatchObject({
      kind: 'light',
      distM: 7,
    });
  });
});

it('can always be saved, whatever happens on the road, and never changes its input', () => {
  const kinds: FallKind[] = ['light', 'scrape', 'heavy', 'cliff'];
  const place = fc.record({
    segmentId: fc.constantFrom('main', 'loop', 'side-road', '', 'Bad Id'),
    distM: fc.oneof(
      fc.double({ min: -10, max: 200_000 }),
      fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, -0, 1e-9, Number.MAX_VALUE),
    ),
  });
  const step = fc.oneof(
    fc.record({ place, continuous: fc.boolean() }),
    fc.record({ place, fall: fc.constantFrom(...kinds) }),
  );
  fc.assert(
    fc.property(fc.array(step, { maxLength: 400 }), (steps) => {
      let journal: TripJournal | undefined;
      for (const entry of steps) {
        const before = JSON.stringify(journal);
        const input = journal;
        journal =
          'fall' in entry
            ? recordFall(journal, entry.place, entry.fall)
            : recordRide(journal, entry.place, { continuous: entry.continuous });
        expect(JSON.stringify(input)).toBe(before);
      }
      if (journal === undefined) return;
      // The save is read back from JSON, so that is what must be valid.
      const read: unknown = JSON.parse(JSON.stringify(journal));
      expect(TripJournalSchema.safeParse(read).error).toBeUndefined();
      expect(read).toEqual(journal);
    }),
  );
});

describe('inside the trip stats', () => {
  const old = { startClockMin: 420, breakdowns: 1, playS: 60, finished: false };
  it('opens old saves without inventing a journal', () => {
    expect(TripStatsSchema.parse(old)).toEqual(old);
    expect('journal' in TripStatsSchema.parse(old)).toBe(false);
    expect('journal' in initTripStats(420)).toBe(false);
  });
  it('survives a ride step and the finish', () => {
    const journal = recordFall(recordRide(undefined, at(5)), at(5), 'light');
    const stats = { ...old, journal };
    expect(TripStatsSchema.parse(stats)).toEqual(stats);
    const stepped = recordStep(stats, { prevFaults: [], nextFaults: [], playDtS: 1 });
    expect(markFinished(stepped)).toMatchObject({ finished: true, journal });
  });
  it.each([
    { legs: [], falls: -1 },
    { legs: [], falls: 0.5 },
    { legs: [{ segmentId: 'main', fromM: -1, toM: 0 }], falls: 0 },
    { legs: [], falls: 0, extra: true },
    { legs: [], falls: 1, worstFall: { kind: 'gentle', segmentId: 'main', distM: 1 } },
    {
      legs: Array.from({ length: 301 }, () => ({ segmentId: 'main', fromM: 0, toM: 1 })),
      falls: 0,
    },
  ])('rejects a broken journal %#', (journal) => {
    expect(TripStatsSchema.safeParse({ ...old, journal }).success).toBe(false);
  });
});
