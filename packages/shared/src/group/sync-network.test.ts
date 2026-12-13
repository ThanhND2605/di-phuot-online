import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  GROUP_ACTIVITIES,
  RideSnapshotSchema,
  SYNC_HEADING_ERROR_RAD,
  predictDistM,
  sampleTrack,
  shouldSend,
  type RideMotion,
  type Track,
  type TrackSample,
} from './sync.ts';

function motion(overrides: Partial<RideMotion> = {}): RideMotion {
  return { distM: 100, lateralM: 0, speedMps: 10, leanRad: 0, ...overrides };
}
function sample(atMs: number, overrides: Partial<RideMotion> = {}): TrackSample {
  return { atMs, seq: atMs, motion: motion(overrides) };
}
function at(track: Track, delayedMs: number): RideMotion {
  const result = sampleTrack(track, delayedMs + 250);
  expect(result).not.toBeNull();
  if (result === null) throw new Error('Nonempty track must have a sample');
  return result;
}
const legacy = {
  userId: '11111111-1111-4111-8111-111111111111',
  seq: 0,
  ...motion(),
};
const full = {
  ...legacy,
  segmentId: 'ha-giang',
  dir: -1,
  x: 10,
  y: -20,
  headingRad: Math.PI / 2,
  activity: 'crash',
  crashTier: 'heavy',
};

describe('E5 snapshot schema', () => {
  it('preserves the legacy four motion fields', () => {
    expect(RideSnapshotSchema.parse(legacy)).toEqual(legacy);
  });
  it('preserves every network and activity field', () => {
    expect(RideSnapshotSchema.parse(full)).toEqual(full);
  });
  it('exports the activity vocabulary and heading threshold', () => {
    expect(GROUP_ACTIVITIES).toEqual([
      'riding',
      'crash',
      'rescue',
      'eating',
      'repairing',
      'sleeping',
      'first-aid',
      'photo',
      'busy',
      'refueling',
      'resting',
      'walking',
      'waiting-support',
      'support-ride',
      'finished',
    ]);
    expect(SYNC_HEADING_ERROR_RAD).toBe(0.15);
  });
  it.each([
    ['uppercase and space', { segmentId: 'Ha Giang', dir: 1 }],
    ['empty segment', { segmentId: '', dir: 1 }],
    ['segment longer than 64', { segmentId: 'a'.repeat(65), dir: 1 }],
    ['zero dir', { segmentId: 'main', dir: 0 }],
    ['dir two', { segmentId: 'main', dir: 2 }],
    ['NaN x', { x: NaN, y: 0 }],
    ['infinite x', { x: Infinity, y: 0 }],
    ['NaN y', { x: 0, y: NaN }],
    ['infinite y', { x: 0, y: Infinity }],
    ['NaN heading', { headingRad: NaN }],
    ['infinite heading', { headingRad: Infinity }],
    ['unknown activity', { activity: 'flying' }],
    ['tier while riding', { activity: 'riding', crashTier: 'light' }],
    ['tier without activity', { crashTier: 'heavy' }],
    ['crash without tier', { activity: 'crash' }],
    ['unknown crash tier', { activity: 'crash', crashTier: 'fatal' }],
    ['x without y', { x: 1 }],
    ['y without x', { y: 1 }],
    ['segment without dir', { segmentId: 'main' }],
    ['dir without segment', { dir: 1 }],
    ['unknown field', { extra: true }],
  ])('rejects %s', (_label, fields) => {
    expect(RideSnapshotSchema.safeParse({ ...legacy, ...fields }).success).toBe(false);
  });
  it.each(['a', 'a'.repeat(64)])('accepts valid segment boundary %s', (segmentId) => {
    const value = { ...legacy, segmentId, dir: 1 };
    expect(RideSnapshotSchema.parse(value)).toEqual(value);
  });
});

describe('E5 directed prediction', () => {
  it('reverse: 100 - 10 × 3 × 1 = 70 m', () => {
    expect(predictDistM({ distM: 100, speedMps: 10, dir: -1 }, 1000)).toBe(70);
  });
  it('legacy: 100 + 10 × 3 × 1 = 130 m', () => {
    expect(predictDistM({ distM: 100, speedMps: 10 }, 1000)).toBe(130);
  });
});

const sendCases: {
  name: string;
  before: Partial<RideMotion>;
  after: Partial<RideMotion>;
  expected: boolean;
}[] = [
  {
    name: 'segment changes',
    before: { segmentId: 'main', dir: 1 },
    after: { segmentId: 'branch' },
    expected: true,
  },
  {
    name: 'dir changes',
    before: { segmentId: 'main', dir: 1 },
    after: { dir: -1 },
    expected: true,
  },
  {
    name: 'riding to eating',
    before: { activity: 'riding' },
    after: { activity: 'eating' },
    expected: true,
  },
  {
    name: 'light to heavy crash',
    before: { activity: 'crash', crashTier: 'light' },
    after: { crashTier: 'heavy' },
    expected: true,
  },
  {
    name: 'heading 0.2 > 0.15',
    before: { headingRad: 0 },
    after: { headingRad: 0.2 },
    expected: true,
  },
  {
    name: 'heading 0.1 < 0.15',
    before: { headingRad: 0 },
    after: { headingRad: 0.1 },
    expected: false,
  },
  {
    name: 'heading wrap: 2π - 6.2 ≈ 0.083 < 0.15',
    before: { headingRad: 3.1 },
    after: { headingRad: -3.1 },
    expected: false,
  },
  {
    name: 'xy error 2.5 > 2 m',
    before: { x: 0, y: 0, headingRad: 0 },
    after: { x: 2.5 },
    expected: true,
  },
  {
    name: 'xy error 1 < 2 m',
    before: { x: 0, y: 0, headingRad: 0 },
    after: { x: 1 },
    expected: false,
  },
  {
    name: 'stationary offroad xy changes by 3 > 2 m',
    before: { x: 0, y: 0, headingRad: 0, speedMps: 0 },
    after: { x: 3 },
    expected: true,
  },
];
function sendPair(test: (typeof sendCases)[number], elapsedMs: number) {
  const before = motion(test.before);
  const distance = (before.speedMps * 3 * elapsedMs) / 1000;
  const current = motion({
    ...before,
    distM: before.distM + distance * (before.dir ?? 1),
    ...(before.x !== undefined && before.y !== undefined
      ? {
          x: before.x + Math.sin(before.headingRad ?? 0) * distance,
          y: before.y + Math.cos(before.headingRad ?? 0) * distance,
        }
      : {}),
    ...test.after,
  });
  return { before, current };
}
describe('E5 shouldSend', () => {
  it.each(sendCases)('$name at 300 ms, otherwise exact prediction', (test) => {
    const { before, current } = sendPair(test, 300);
    expect(shouldSend({ motion: before, atMs: 1000 }, current, 1300)).toBe(test.expected);
  });
  it.each(sendCases)('rate limits $name at 150 < 200 ms', (test) => {
    const { before, current } = sendPair(test, 150);
    expect(shouldSend({ motion: before, atMs: 1000 }, current, 1150)).toBe(false);
  });
});

describe('E5 sampleTrack', () => {
  it('xy midpoint: (0 + 10)/2 = 5, (0 + 20)/2 = 10', () => {
    const result = at([sample(0, { x: 0, y: 0 }), sample(1000, { x: 10, y: 20 })], 500);
    expect(result.x).toBe(5);
    expect(result.y).toBe(10);
  });
  it('heading 3 to -3 midpoint follows the short arc through π', () => {
    const result = at([sample(0, { headingRad: 3 }), sample(1000, { headingRad: -3 })], 500);
    expect(result.headingRad).toBeGreaterThan(-Math.PI);
    expect(result.headingRad).toBeLessThanOrEqual(Math.PI);
    expect(Math.cos(result.headingRad ?? NaN)).toBeCloseTo(-1, 6);
    expect(Math.abs(Math.sin(result.headingRad ?? NaN))).toBeLessThan(0.01);
  });
  it('same reverse segment midpoint: 500 + (400 - 500)/2 = 450', () => {
    const result = at(
      [
        sample(0, { segmentId: 'main', dir: -1, distM: 500 }),
        sample(1000, { segmentId: 'main', dir: -1, distM: 400 }),
      ],
      500,
    );
    expect(result).toMatchObject({ segmentId: 'main', dir: -1, distM: 450 });
  });
  it.each([
    [250, 'main', 1, 9000],
    [500, 'branch', -1, 1000],
    [750, 'branch', -1, 1000],
  ] as const)(
    'different segments at ratio %s/1000 select %s without mixing distM',
    (t, segmentId, dir, distM) => {
      const result = at(
        [
          sample(0, { segmentId: 'main', dir: 1, distM: 9000 }),
          sample(1000, { segmentId: 'branch', dir: -1, distM: 1000 }),
        ],
        t,
      );
      expect(result).toMatchObject({ segmentId, dir, distM });
    },
  );
  it.each([
    [250, 1, 500],
    [750, -1, 400],
  ] as const)(
    'same segment but changed dir at ratio %s/1000 selects whole position',
    (t, dir, distM) => {
      expect(
        at(
          [
            sample(0, { segmentId: 'main', dir: 1, distM: 500 }),
            sample(1000, { segmentId: 'main', dir: -1, distM: 400 }),
          ],
          t,
        ),
      ).toMatchObject({ segmentId: 'main', dir, distM });
    },
  );
  it('activity and crash tier remain on left sample at ratio 900/1000', () => {
    expect(
      at(
        [
          sample(0, { activity: 'crash', crashTier: 'light' }),
          sample(1000, { activity: 'riding' }),
        ],
        900,
      ),
    ).toMatchObject({ activity: 'crash', crashTier: 'light' });
  });
  it('activity switches at the exact right receipt time and clears crashTier', () => {
    const result = at(
      [
        sample(0, { activity: 'crash', crashTier: 'heavy' }),
        sample(1000, { activity: 'eating' }),
        sample(2000, { activity: 'riding' }),
      ],
      1000,
    );
    expect(result.activity).toBe('eating');
    expect(result).not.toHaveProperty('crashTier');
  });
  it('reverse extrapolation: 1000 - 10 × 3 × 0.5 = 985', () => {
    expect(at([sample(1000, { segmentId: 'main', dir: -1, distM: 1000 })], 1500).distM).toBe(985);
  });
  it('xy extrapolation at π/2: x = 10 + 10 × 3 × 0.5 = 25, y = 20', () => {
    const result = at([sample(1000, { x: 10, y: 20, headingRad: Math.PI / 2 })], 1500);
    expect(result.x).toBeCloseTo(25, 8);
    expect(result.y).toBeCloseTo(20, 8);
  });
  it('xy cap: 10 + 10 × 3 × min(10, 4) = 130', () => {
    const result = at([sample(1000, { x: 10, y: 20, headingRad: Math.PI / 2 })], 11000);
    expect(result.x).toBeCloseTo(130, 8);
    expect(result.y).toBeCloseTo(20, 8);
  });
  it('reverse through zero: max(0, 10 - 10 × 3 × 0.5) = 0', () => {
    expect(at([sample(1000, { segmentId: 'main', dir: -1, distM: 10 })], 1500).distM).toBe(0);
  });
  it.each([500, 1500])('legacy track has undefined xy at delayed time %s', (t) => {
    const result = at([sample(0), sample(1000)], t);
    expect(result.x).toBeUndefined();
    expect(result.y).toBeUndefined();
  });
});

const finiteHeading = fc.double({
  min: -100 * Math.PI,
  max: 100 * Math.PI,
  noNaN: true,
  noDefaultInfinity: true,
});
const arc = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const networkMotion = fc.record({
  distM: fc.integer({ min: 0, max: 10000 }),
  lateralM: fc.integer({ min: -20, max: 20 }),
  speedMps: fc.integer({ min: 0, max: 100 }),
  leanRad: fc.double({ min: -1, max: 1, noNaN: true, noDefaultInfinity: true }),
  segmentId: fc.constantFrom('main', 'branch'),
  dir: fc.constantFrom<1 | -1>(1, -1),
  x: fc.integer({ min: -10000, max: 10000 }),
  y: fc.integer({ min: -10000, max: 10000 }),
  headingRad: finiteHeading,
});
describe('E5 sync properties', () => {
  it('any heading midpoint is normalized and within π/2 of both endpoints', () => {
    fc.assert(
      fc.property(finiteHeading, finiteHeading, (a, b) => {
        const h = at(
          [sample(0, { headingRad: a }), sample(1000, { headingRad: b })],
          500,
        ).headingRad;
        expect(h).toBeGreaterThan(-Math.PI);
        expect(h).toBeLessThanOrEqual(Math.PI);
        expect(arc(h ?? NaN, a)).toBeLessThanOrEqual(Math.PI / 2 + 1e-10);
        expect(arc(h ?? NaN, b)).toBeLessThanOrEqual(Math.PI / 2 + 1e-10);
      }),
      { seed: 20261127, numRuns: 200 },
    );
  });
  it('valid directed tracks always sample a finite nonnegative distM', () => {
    fc.assert(
      fc.property(
        fc.array(networkMotion, { minLength: 1, maxLength: 10 }),
        fc.integer({ min: -1000, max: 20000 }),
        (motions, t) => {
          const track = motions.map((value, seq) => ({ atMs: seq * 200, seq, motion: value }));
          const result = at(track, t);
          expect(Number.isFinite(result.distM)).toBe(true);
          expect(result.distM).toBeGreaterThanOrEqual(0);
        },
      ),
      { seed: 20261127, numRuns: 200 },
    );
  });
});
