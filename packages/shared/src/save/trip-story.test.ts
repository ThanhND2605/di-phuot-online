import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  journalCoverage,
  recordFall,
  recordRide,
  rideProfile,
  riddenParts,
  tripDays,
  tripFalls,
  type RideProfilePoint,
  type TripJournal,
} from '@phuot/shared';

// Acceptance tests for SPEC §11, T39 6.3. Production functions deliberately remain stubs.
// Confirmed journal constants: STEP = 50 m, JUMP = 200 m, MAX_LEGS = 300.
type Leg = TripJournal['legs'][number];
const leg = (fromM: number, toM: number, segmentId = 'main'): Leg => ({
  segmentId,
  fromM,
  toM,
});
const journal = (...legs: Leg[]): TripJournal => ({ legs, falls: 0 });
const lengthM = (legs: Leg[]) =>
  legs.reduce((total, part) => total + Math.abs(part.toM - part.fromM), 0);
const point = (rideM: number, elevM: number): RideProfilePoint => ({ rideM, elevM });
const elevation = (segmentId: string, distM: number) => distM + (segmentId === 'loop' ? 1000 : 0);

// Calibration: stepSteerRide on haGiangNetwork, dt = 0.05 s, defaultMotorbike,
// starting in the right lane at 1.6 m; recordRide at both ends of every step.
// Each road was measured independently to the game's 5 m finish tolerance.
// Main road |odometer - journal|: autopilot 143.70430091020535 m (0.08670272%),
// fixed right-lane target 126.54784852618468 m (0.07635943%), and a sinusoidal
// lane target of +/-2 m every 40 m 2066.047649968794 m (1.23223973%).
// Autopilot completed Du Gia and all three Lung Cu roads too. Among completed,
// entirely on-road runs, the largest ratio was weaving on Lung Cu Ma Le:
// 134.5285754992674 / 6984.528575499267 = 1.9260938522% of the odometer.
// Round up to 2%, below the 5% cap. Incomplete/off-road branch attempts are excluded.
// Allowance = JOURNAL_STEP_M per leg + 2% of odometerM; no fixed extra 1 m.
const measured160KmOdometerM = 162_066.0476499688; // 160000 + worst complete-run gap.
// Scale the worst relative gap too: 160000 × 6984.528575499267 / 6850.
const measuredWorstRatio160KmOdometerM = 163_142.27329633327;

describe('riddenParts: the map shows only the road visited', () => {
  it.each([undefined, journal()])('has no parts without recorded road: %j', (input) => {
    expect(riddenParts(input)).toEqual([]);
  });

  it('keeps a single forward leg', () => {
    expect(riddenParts(journal(leg(100, 450)))).toEqual([leg(100, 450)]);
  });

  it('normalizes a reverse leg and does not count the return twice', () => {
    expect(riddenParts(journal(leg(500, 100), leg(100, 350)))).toEqual([leg(100, 500)]);
  });

  it('keeps disjoint intervals in order of first visit, rather than sorting by metres', () => {
    expect(riddenParts(journal(leg(800, 1000), leg(100, 300)))).toEqual([
      leg(800, 1000),
      leg(100, 300),
    ]);
  });

  it('merges intervals touching at exactly one edge', () => {
    expect(riddenParts(journal(leg(300, 100), leg(300, 550)))).toEqual([leg(100, 550)]);
  });

  it('keeps first-visit order across interleaved roads and later extensions', () => {
    const input = journal(
      leg(200, 400, 'loop'),
      leg(0, 200),
      leg(500, 300, 'loop'),
      leg(100, 300),
      leg(0, 100, 'side-road'),
      leg(900, 800),
    );
    expect(riddenParts(input)).toEqual([
      leg(200, 500, 'loop'),
      leg(0, 300),
      leg(0, 100, 'side-road'),
      leg(800, 900),
    ]);
  });

  it('puts a later bridge of two old intervals at the earliest visit of either interval', () => {
    expect(
      riddenParts(journal(leg(800, 1000), leg(0, 100, 'loop'), leg(100, 300), leg(300, 800))),
    ).toEqual([leg(100, 1000), leg(0, 100, 'loop')]);
  });

  it('drops zero-length legs without giving their road an earlier place in the order', () => {
    expect(riddenParts(journal(leg(50, 50), leg(0, 100, 'loop'), leg(100, 200)))).toEqual([
      leg(0, 100, 'loop'),
      leg(100, 200),
    ]);
  });

  it('does not sort, reverse or extend the input in place', () => {
    const input = journal(leg(500, 300), leg(0, 100, 'loop'), leg(200, 400));
    const before = JSON.stringify(input);
    input.legs.forEach(Object.freeze);
    Object.freeze(input.legs);
    Object.freeze(input);
    expect(riddenParts(input)).toEqual([leg(200, 500), leg(0, 100, 'loop')]);
    expect(JSON.stringify(input)).toBe(before);
  });
});

describe('journalCoverage: old or shortened journals must not claim completeness', () => {
  // An absent/empty road record is none even at odometer 0. A recorded starting place
  // (a zero-length leg) is evidence of a new, stationary trip and can be full.
  it.each([
    { input: undefined, odometerM: 1000 },
    { input: undefined, odometerM: 0 },
    { input: journal(), odometerM: 1000 },
    { input: journal(), odometerM: 0 },
  ])('reports none for $input at $odometerM m', ({ input, odometerM }) => {
    expect(journalCoverage(input, odometerM)).toBe('none');
  });

  it('is full when recorded length equals the odometer', () => {
    expect(journalCoverage(journal(leg(0, 1000)), 1000)).toBe('full');
  });

  it('allows a 49 m unrecorded tail per leg, including reverse travel', () => {
    const input = journal(leg(0, 100), leg(500, 400, 'loop'), leg(300, 400, 'side-road'));
    expect(journalCoverage(input, 447)).toBe('full'); // 300 + 3 × 49.
  });

  it('includes the exact 50 m allowance per leg', () => {
    expect(journalCoverage(journal(leg(0, 100), leg(500, 400, 'loop')), 300)).toBe('full');
  });

  // 9750 recorded + 50 quantization + 2% of the 10000 m odometer = exactly 10000.
  // These literals distinguish a fraction of the odometer from one of recorded length.
  it.each([
    { odometerM: 9999.99, expected: 'full' },
    { odometerM: 10_000, expected: 'full' },
    { odometerM: 10_000.01, expected: 'partial' },
  ])('allows 2% of $odometerM m plus 50 m per leg: $expected', ({ odometerM, expected }) => {
    expect(journalCoverage(journal(leg(0, 9750)), odometerM)).toBe(expected);
  });

  it.each([
    { odometerM: 10_000, expected: 'full' },
    { odometerM: 10_000.01, expected: 'partial' },
  ])('keeps the 50 m allowance per leg with the new ratio: $odometerM m', (test) => {
    // 9700 recorded + 2 × 50 + 2% × 10000 = 10000.
    expect(journalCoverage(journal(leg(0, 4850), leg(0, 4850, 'loop')), test.odometerM)).toBe(
      test.expected,
    );
  });

  it('accepts a 160 km leg with the exact worst measured complete-run gap', () => {
    expect(journalCoverage(journal(leg(0, 160_000)), measured160KmOdometerM)).toBe('full');
  });

  it('also accepts a 160 km leg with the worst measured relative gap of 1.9260938522%', () => {
    expect(journalCoverage(journal(leg(0, 160_000)), measuredWorstRatio160KmOdometerM)).toBe(
      'full',
    );
  });

  it('detects the missing first 10% of a 160 km trip despite the measured steering gap', () => {
    expect(journalCoverage(journal(leg(16_000, 160_000)), measured160KmOdometerM)).toBe('partial');
  });

  it('still detects the missing first 10% when the worst measured ratio is scaled to 160 km', () => {
    expect(journalCoverage(journal(leg(16_000, 160_000)), measuredWorstRatio160KmOdometerM)).toBe(
      'partial',
    );
  });

  it('does not mistake the second half of an old trip for a complete trip', () => {
    expect(journalCoverage(journal(leg(5000, 10_000)), 10_000)).toBe('partial');
  });

  it('reports partial at exactly 300 legs even when every metre seems accounted for', () => {
    const input = journal(
      ...Array.from({ length: 300 }, (_, index) => leg(index % 2 ? 100 : 0, index % 2 ? 0 : 100)),
    );
    expect(journalCoverage(input, 30_000)).toBe('partial');
  });

  it('can still be full just below the cap, at 299 legs', () => {
    const input = journal(
      ...Array.from({ length: 299 }, (_, index) => leg(index % 2 ? 100 : 0, index % 2 ? 0 : 100)),
    );
    expect(journalCoverage(input, 29_900)).toBe('full');
  });

  it('accepts a recorded start at odometer zero', () => {
    expect(journalCoverage(journal(leg(321, 321)), 0)).toBe('full');
  });

  it('cannot explain 100 m using only a starting place', () => {
    expect(journalCoverage(journal(leg(321, 321)), 100)).toBe('partial');
  });

  it('sums all traversals, rather than the map union, after many turns', () => {
    const input = journal(
      ...Array.from({ length: 12 }, (_, index) => leg(index % 2 ? 100 : 0, index % 2 ? 0 : 100)),
    );
    expect(journalCoverage(input, 1200)).toBe('full');
  });
});

describe('tripFalls: only claim zero when the whole trip was recorded', () => {
  it('can say zero falls for a full journal', () => {
    expect(tripFalls(journal(leg(0, 1000)), 1000)).toEqual({ count: 0, atLeast: false });
  });

  it.each([
    { odometerM: 10_000, expected: { count: 0, atLeast: false } },
    { odometerM: 10_000.01, expected: undefined },
  ])('only shows zero falls through the 2% coverage boundary: $odometerM m', (test) => {
    expect(tripFalls(journal(leg(0, 9750)), test.odometerM)).toEqual(test.expected);
  });

  it.each([
    { odometerM: 10_000, atLeast: false },
    { odometerM: 10_000.01, atLeast: true },
  ])('preserves count and worst on both sides of the 2% boundary: $odometerM m', (test) => {
    const input = recordFall(journal(leg(0, 9750)), { segmentId: 'main', distM: 800 }, 'heavy');
    expect(tripFalls(input, test.odometerM)).toEqual({
      count: 1,
      atLeast: test.atLeast,
      worst: { kind: 'heavy', segmentId: 'main', distM: 800 },
    });
  });

  it('can show zero falls after a 160 km trip with the worst measured steering gap', () => {
    expect(tripFalls(journal(leg(0, 160_000)), measured160KmOdometerM)).toEqual({
      count: 0,
      atLeast: false,
    });
  });

  it('hides zero falls when 10% of that 160 km trip is missing', () => {
    expect(tripFalls(journal(leg(16_000, 160_000)), measured160KmOdometerM)).toBeUndefined();
  });

  it('hides zero falls when the first half of the journal is missing', () => {
    expect(tripFalls(journal(leg(500, 1000)), 1000)).toBeUndefined();
  });

  it.each([0, 1000])('hides zero falls without a journal, including at %s m', (odometerM) => {
    expect(tripFalls(undefined, odometerM)).toBeUndefined();
  });

  it('hides zero falls with an empty journal', () => {
    expect(tripFalls(journal(), 1000)).toBeUndefined();
  });

  it('hides zero falls once the journal has reached its cap', () => {
    const input = journal(...Array.from({ length: 300 }, () => leg(0, 100)));
    expect(tripFalls(input, 30_000)).toBeUndefined();
  });

  it('reports the exact count and worst place for a full journal written by recordFall', () => {
    let input = recordFall(journal(leg(0, 1000)), { segmentId: 'main', distM: 200 }, 'heavy');
    input = recordFall(input, { segmentId: 'main', distM: 800 }, 'light');
    expect(tripFalls(input, 1000)).toEqual({
      count: 2,
      atLeast: false,
      worst: { kind: 'heavy', segmentId: 'main', distM: 200 },
    });
  });

  it('marks recorded falls as a lower bound and keeps worst when the road is incomplete', () => {
    const input = recordFall(journal(leg(500, 1000)), { segmentId: 'main', distM: 750 }, 'cliff');
    expect(tripFalls(input, 1000)).toEqual({
      count: 1,
      atLeast: true,
      worst: { kind: 'cliff', segmentId: 'main', distM: 750 },
    });
  });

  it('still reports falls without any road legs or a saved worst place', () => {
    expect(tripFalls({ legs: [], falls: 3 }, 1000)).toEqual({ count: 3, atLeast: true });
  });

  it('reports an exact positive count without inventing a missing worst place', () => {
    expect(tripFalls({ ...journal(leg(0, 1000)), falls: 2 }, 1000)).toEqual({
      count: 2,
      atLeast: false,
    });
  });
});

describe('rideProfile: ordered samples along the actual recorded journey', () => {
  // Sampling restarts at each leg's fromM and always includes its toM. rideM counts
  // recorded traversal even through missing elevation, but excludes jumps and gaps.
  it.each([undefined, journal()])('has no profile without recorded road: %j', (input) => {
    expect(rideProfile(input, elevation, 100)).toEqual([]);
  });

  it('samples forward and includes the endpoint when length is not a multiple of stepM', () => {
    expect(rideProfile(journal(leg(25, 275)), elevation, 100)).toEqual([
      [point(0, 25), point(100, 125), point(200, 225), point(250, 275)],
    ]);
  });

  it('samples reverse travel with decreasing road metres and increasing rideM', () => {
    expect(rideProfile(journal(leg(275, 25)), elevation, 100)).toEqual([
      [point(0, 275), point(100, 175), point(200, 75), point(250, 25)],
    ]);
  });

  it('keeps both endpoints of a leg shorter than the sample step', () => {
    expect(rideProfile(journal(leg(30, 55)), elevation, 100)).toEqual([
      [point(0, 30), point(25, 55)],
    ]);
  });

  it('keeps an exact step endpoint once', () => {
    expect(rideProfile(journal(leg(0, 200)), elevation, 100)).toEqual([
      [point(0, 0), point(100, 100), point(200, 200)],
    ]);
  });

  it('follows the return trip rather than merging or sorting overlapping legs', () => {
    expect(rideProfile(journal(leg(0, 200), leg(200, 50)), elevation, 100)).toEqual([
      [point(0, 0), point(100, 100), point(200, 200), point(300, 100), point(350, 50)],
    ]);
  });

  it('joins different roads and keeps both elevations at the same rideM', () => {
    expect(rideProfile(journal(leg(0, 100), leg(900, 1000, 'loop')), elevation, 100)).toEqual([
      [point(0, 0), point(100, 100), point(100, 1900), point(200, 2000)],
    ]);
  });

  it('uses one junction point when two different roads agree on elevation', () => {
    const heights = (segmentId: string, distM: number) =>
      segmentId === 'loop' ? distM - 800 : distM;
    expect(rideProfile(journal(leg(0, 100), leg(900, 1000, 'loop')), heights, 100)).toEqual([
      [point(0, 0), point(100, 100), point(200, 200)],
    ]);
  });

  it.each([150, 300])('joins a same-road gap ending at %s m without adding its length', (fromM) => {
    expect(rideProfile(journal(leg(0, 100), leg(fromM, fromM + 100)), elevation, 100)).toEqual([
      [point(0, 0), point(100, 100), point(100, fromM), point(200, fromM + 100)],
    ]);
  });

  it('uses the absolute gap for a reverse leg at exactly the 200 m jump threshold', () => {
    expect(rideProfile(journal(leg(500, 400), leg(200, 100)), elevation, 100)).toEqual([
      [point(0, 500), point(100, 400), point(100, 200), point(200, 100)],
    ]);
  });

  it('starts a new piece at a 201 m jump and carries rideM on from the previous piece', () => {
    expect(rideProfile(journal(leg(0, 100), leg(301, 451)), elevation, 100)).toEqual([
      [point(0, 0), point(100, 100)],
      [point(100, 301), point(200, 401), point(250, 451)],
    ]);
  });

  it('also splits a reverse jump larger than 200 m', () => {
    expect(rideProfile(journal(leg(500, 400), leg(199, 99)), elevation, 100)).toEqual([
      [point(0, 500), point(100, 400)],
      [point(100, 199), point(200, 99)],
    ]);
  });

  it('splits at missing elevation without erasing travelled distance across the hole', () => {
    const heights = (segmentId: string, distM: number) =>
      distM === 200 ? undefined : elevation(segmentId, distM);
    expect(rideProfile(journal(leg(0, 500)), heights, 100)).toEqual([
      [point(0, 0), point(100, 100)],
      [point(300, 300), point(400, 400), point(500, 500)],
    ]);
  });

  it('splits multiple missing samples on a reverse traversal', () => {
    const heights = (segmentId: string, distM: number) =>
      distM >= 200 && distM <= 300 ? undefined : elevation(segmentId, distM);
    expect(rideProfile(journal(leg(500, 0)), heights, 100)).toEqual([
      [point(0, 500), point(100, 400)],
      [point(400, 100), point(500, 0)],
    ]);
  });

  it('does not bridge missing elevation at a change of road', () => {
    const heights = (segmentId: string, distM: number) =>
      segmentId === 'loop' && distM === 0 ? undefined : elevation(segmentId, distM);
    expect(rideProfile(journal(leg(0, 100), leg(0, 200, 'loop')), heights, 100)).toEqual([
      [point(0, 0), point(100, 100)],
      [point(200, 1100), point(300, 1200)],
    ]);
  });

  it('drops singleton pieces without resetting the cumulative distance', () => {
    const heights = (segmentId: string, distM: number) =>
      distM === 100 || distM === 300 ? undefined : elevation(segmentId, distM);
    expect(rideProfile(journal(leg(0, 500)), heights, 100)).toEqual([
      [point(400, 400), point(500, 500)],
    ]);
  });

  it('drops an isolated point at a jump before starting the next piece', () => {
    const heights = (segmentId: string, distM: number) =>
      distM === 100 ? undefined : elevation(segmentId, distM);
    expect(rideProfile(journal(leg(0, 100), leg(400, 500)), heights, 100)).toEqual([
      [point(100, 400), point(200, 500)],
    ]);
  });

  it('returns no pieces when every sample lacks elevation', () => {
    expect(rideProfile(journal(leg(0, 300)), () => undefined, 100)).toEqual([]);
  });

  it('ignores zero-length legs, including a zero-only journal', () => {
    expect(rideProfile(journal(leg(50, 50)), elevation, 100)).toEqual([]);
    expect(rideProfile(journal(leg(50, 50), leg(0, 100)), elevation, 100)).toEqual([
      [point(0, 0), point(100, 100)],
    ]);
  });

  it('omits unknown endpoints and retains the first and last known sample of each piece', () => {
    const heights = (segmentId: string, distM: number) =>
      distM === 25 || distM === 275 ? undefined : elevation(segmentId, distM);
    expect(rideProfile(journal(leg(25, 275)), heights, 100)).toEqual([
      [point(100, 125), point(200, 225)],
    ]);
  });
});

describe('tripDays: calendar days touched, counting both the start and finish day', () => {
  it.each([
    { name: 'no elapsed time', startClockMin: 420, clockMin: 420, days: 1 },
    { name: 'same day', startClockMin: 420, clockMin: 1439, days: 1 },
    { name: 'one minute across midnight', startClockMin: 1439.5, clockMin: 1440.5, days: 2 },
    { name: 'ending exactly at midnight', startClockMin: 1439, clockMin: 1440, days: 2 },
    { name: 'starting exactly at midnight', startClockMin: 1440, clockMin: 1441, days: 1 },
    { name: 'three calendar days', startClockMin: 420, clockMin: 3000, days: 3 },
    { name: 'a later starting day', startClockMin: 3300, clockMin: 4320, days: 2 },
    { name: 'less than a day but two dates', startClockMin: 1380, clockMin: 1500, days: 2 },
    { name: 'start at zero', startClockMin: 0, clockMin: 0, days: 1 },
  ])('$name: $startClockMin to $clockMin gives $days', ({ startClockMin, clockMin, days }) => {
    expect(tripDays({ startClockMin, clockMin })).toBe(days);
  });
});

describe('properties over generated journeys', () => {
  const arbitraryJournal = fc
    .array(
      fc.record({
        segmentId: fc.constantFrom('main', 'loop', 'side-road'),
        fromM: fc.integer({ min: 0, max: 5000 }),
        toM: fc.integer({ min: 0, max: 5000 }),
      }),
      { maxLength: 30 },
    )
    .map((legs) => journal(...legs));

  it('never draws more unique road than the total recorded traversal', () => {
    fc.assert(
      fc.property(arbitraryJournal, (input) => {
        const parts = riddenParts(input);
        expect(lengthM(parts)).toBeLessThanOrEqual(lengthM(input.legs));
        for (const part of parts) expect(part.fromM).toBeLessThan(part.toM);
      }),
      { numRuns: 80, seed: 6301 },
    );
  });

  it('never leaves overlapping or touching output intervals on the same road', () => {
    fc.assert(
      fc.property(arbitraryJournal, (input) => {
        const parts = riddenParts(input);
        for (let index = 0; index < parts.length; index++) {
          const left = parts[index]!;
          for (const right of parts.slice(index + 1)) {
            if (left.segmentId !== right.segmentId) continue;
            expect(left.toM < right.fromM || right.toM < left.fromM).toBe(true);
          }
        }
      }),
      { numRuns: 80, seed: 6302 },
    );
  });

  it('keeps rideM nondecreasing and within total leg length, including missing elevations', () => {
    fc.assert(
      fc.property(arbitraryJournal, fc.integer({ min: 100, max: 500 }), (input, stepM) => {
        const heights = (segmentId: string, distM: number) =>
          Math.floor(distM / 100) % 5 === 2 ? undefined : elevation(segmentId, distM);
        const pieces = rideProfile(input, heights, stepM);
        const samples = pieces.flat();
        for (const piece of pieces) expect(piece.length).toBeGreaterThanOrEqual(2);
        let previousM = 0;
        for (const sample of samples) {
          expect(sample.rideM).toBeGreaterThanOrEqual(previousM);
          expect(sample.rideM).toBeLessThanOrEqual(lengthM(input.legs));
          previousM = sample.rideM;
        }
        expect(samples.at(-1)?.rideM ?? 0).toBeLessThanOrEqual(lengthM(input.legs));
      }),
      { numRuns: 80, seed: 6303 },
    );
  });

  // Each leg is a continuous road traversal, forwards or backwards, on connected roads.
  // Coordinates and step lengths include fractions of a metre. Calling recordRide for
  // both ends of each step mirrors SimSession.commit; odometer sums actual movement.
  type ContinuousRoad = {
    lengthSixteenths: number;
    strideSixteenths: number;
    offsetSixteenths: number;
    reverse: boolean;
  };
  const continuousJourney: fc.Arbitrary<ContinuousRoad[]> = fc.array(
    fc.record({
      lengthSixteenths: fc.integer({ min: 6400, max: 16_000 }),
      strideSixteenths: fc.integer({ min: 64, max: 320 }),
      offsetSixteenths: fc.integer({ min: 0, max: 1600 }),
      reverse: fc.boolean(),
    }),
    { minLength: 4, maxLength: 8 },
  );

  function recordContinuousJourney(roads: ContinuousRoad[]) {
    let recorded: TripJournal | undefined;
    let odometerM = 0;
    roads.forEach((road, index) => {
      const segmentId = `road-${index}`;
      const roadLengthM = road.lengthSixteenths / 16;
      const startM = road.offsetSixteenths / 16 + (road.reverse ? roadLengthM : 0);
      const direction = road.reverse ? -1 : 1;
      let travelledM = 0;
      let distM = startM;
      while (travelledM < roadLengthM) {
        recorded = recordRide(recorded, { segmentId, distM });
        const movedM = Math.min(road.strideSixteenths / 16, roadLengthM - travelledM);
        const nextM = distM + direction * movedM;
        odometerM += Math.abs(nextM - distM);
        travelledM += movedM;
        distM = nextM;
        recorded = recordRide(recorded, { segmentId, distM });
      }
    });
    return { recorded: recorded!, odometerM };
  }

  it('recognizes a complete continuous random trip written by the real recordRide', () => {
    fc.assert(
      fc.property(continuousJourney, (roads) => {
        const { recorded, odometerM } = recordContinuousJourney(roads);
        expect(journalCoverage(recorded, odometerM)).toBe('full');
      }),
      { numRuns: 60, seed: 6304 },
    );
  });

  it('rejects completeness when the first half of that real journal is removed', () => {
    fc.assert(
      fc.property(continuousJourney, (roads) => {
        const { recorded, odometerM } = recordContinuousJourney(roads);
        const secondHalf = {
          ...recorded,
          legs: recorded.legs.slice(Math.floor(recorded.legs.length / 2)),
        };
        expect(journalCoverage(secondHalf, odometerM)).toBe('partial');
      }),
      { numRuns: 60, seed: 6305 },
    );
  });
});
