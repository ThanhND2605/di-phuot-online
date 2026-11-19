import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { SPEED_SCALE } from '../ride/motorbike';
import * as sync from './sync';
import { lagWarnings } from './lag';
import {
  SYNC_MIN_INTERVAL_MS,
  SYNC_HEARTBEAT_MS,
  SYNC_DIST_ERROR_M,
  SYNC_LATERAL_ERROR_M,
  SYNC_SPEED_ERROR_MPS,
  SYNC_INTERP_DELAY_MS,
  SYNC_MAX_EXTRAPOLATE_MS,
  SYNC_BUFFER_SIZE,
  RideSnapshotSchema,
  predictDistM,
  shouldSend,
  pushSample,
  sampleTrack,
} from './sync';
import type { RideMotion, RideSnapshot, Track, TrackSample } from './sync';

const USER = '11111111-1111-4111-8111-111111111111';

function motion(overrides: Partial<RideMotion> = {}): RideMotion {
  return { distM: 100, lateralM: 0, speedMps: 10, leanRad: 0, ...overrides };
}

function snapshot(): RideSnapshot {
  return { userId: USER, seq: 0, ...motion() };
}

function sample(atMs: number, seq: number, overrides: Partial<RideMotion> = {}): TrackSample {
  return { atMs, seq, motion: motion(overrides) };
}

const motionArb = fc.record({
  distM: fc.integer({ min: 0, max: 1_000_000 }),
  lateralM: fc.integer({ min: -10, max: 10 }),
  speedMps: fc.integer({ min: 0, max: 100 }),
  leanRad: fc.integer({ min: -1, max: 1 }),
});

describe('sync constants (group-sync-design §2.1)', () => {
  it('exports all exact thresholds and the ride speed scale', () => {
    expect(SYNC_MIN_INTERVAL_MS).toBe(200);
    expect(SYNC_HEARTBEAT_MS).toBe(3000);
    expect(SYNC_DIST_ERROR_M).toBe(2);
    expect(SYNC_LATERAL_ERROR_M).toBe(0.3);
    expect(SYNC_SPEED_ERROR_MPS).toBe(1);
    expect(SYNC_INTERP_DELAY_MS).toBe(250);
    expect(SYNC_MAX_EXTRAPOLATE_MS).toBe(4000);
    expect(SYNC_BUFFER_SIZE).toBe(10);
    expect(SPEED_SCALE).toBe(3);
  });
});

describe('track reset constant (group-sync-design §2.1)', () => {
  it('exports SYNC_TRACK_RESET_MS as 6000', () => {
    expect((sync as Record<string, unknown>)['SYNC_TRACK_RESET_MS']).toBe(6000);
  });
});

describe('RideSnapshotSchema (group-sync-design §2.1)', () => {
  it('accepts a valid snapshot, including negative lateral distance and lean', () => {
    const value = { ...snapshot(), lateralM: -0.5, leanRad: -0.2 };
    expect(RideSnapshotSchema.parse(value)).toEqual(value);
  });

  it('accepts zero sequence, distance and speed', () => {
    expect(RideSnapshotSchema.safeParse({ ...snapshot(), distM: 0, speedMps: 0 }).success).toBe(
      true,
    );
  });

  it.each(['', 'not-a-uuid', '11111111-1111-1111-1111-111111111111'])(
    'rejects invalid userId %j',
    (userId) => {
      expect(RideSnapshotSchema.safeParse({ ...snapshot(), userId }).success).toBe(false);
    },
  );

  it.each([-1, 0.5])('rejects negative or fractional seq %s', (seq) => {
    expect(RideSnapshotSchema.safeParse({ ...snapshot(), seq }).success).toBe(false);
  });

  it.each(['distM', 'speedMps'] as const)('rejects negative %s', (field) => {
    expect(RideSnapshotSchema.safeParse({ ...snapshot(), [field]: -1 }).success).toBe(false);
  });

  const nonFiniteCases = (['seq', 'distM', 'lateralM', 'speedMps', 'leanRad'] as const).flatMap(
    (field) => [NaN, Infinity, -Infinity].map((value) => ({ field, value })),
  );
  it.each(nonFiniteCases)('rejects $value in $field', ({ field, value }) => {
    expect(RideSnapshotSchema.safeParse({ ...snapshot(), [field]: value }).success).toBe(false);
  });

  it('rejects extra fields', () => {
    expect(RideSnapshotSchema.safeParse({ ...snapshot(), atMs: 1000 }).success).toBe(false);
  });
});

describe('predictDistM (group-sync-design §2.1)', () => {
  it('advances 100 m by 10 × 3 × 1 = 30 m in 1000 ms', () => {
    expect(predictDistM({ distM: 100, speedMps: 10 }, 1000)).toBe(130);
  });

  it('preserves distance at zero elapsed time', () => {
    expect(predictDistM({ distM: 100, speedMps: 10 }, 0)).toBe(100);
  });

  it('preserves distance at zero speed', () => {
    expect(predictDistM({ distM: 100, speedMps: 0 }, 1000)).toBe(100);
  });

  it.each([-1, NaN, Infinity, -Infinity])('throws RangeError for elapsedMs %s', (elapsedMs) => {
    expect(() => predictDistM({ distM: 100, speedMps: 10 }, elapsedMs)).toThrow(RangeError);
  });
});

describe('shouldSend, in priority order (group-sync-design §2.1)', () => {
  const last = { motion: motion({ speedMps: 0 }), atMs: 1000 };

  it('step 1: sends immediately without last, even at time zero', () => {
    expect(shouldSend(undefined, motion(), 0)).toBe(true);
  });

  it('step 2 precedes errors: rejects 199 ms even with all errors far above thresholds', () => {
    expect(shouldSend(last, motion({ distM: 1000, lateralM: 5, speedMps: 50 }), 1199)).toBe(false);
  });

  it('step 3 precedes the no-error fallback: sends at exactly 3000 ms', () => {
    expect(shouldSend(last, last.motion, 4000)).toBe(true);
  });

  it('step 4: sends at exactly 200 ms with 2.01 m distance error', () => {
    expect(shouldSend(last, motion({ distM: 102.01, speedMps: 0 }), 1200)).toBe(true);
  });

  it('step 4: does not send for exactly 2 m distance error', () => {
    expect(shouldSend(last, motion({ distM: 102, speedMps: 0 }), 1200)).toBe(false);
  });

  it('step 4: sends for 0.31 m lateral error', () => {
    expect(shouldSend(last, motion({ lateralM: 0.31, speedMps: 0 }), 1200)).toBe(true);
  });

  it('step 4: does not send for exactly 0.3 m lateral error', () => {
    expect(shouldSend(last, motion({ lateralM: 0.3, speedMps: 0 }), 1200)).toBe(false);
  });

  it('step 4: sends for 1.01 m/s speed error', () => {
    expect(shouldSend(last, motion({ speedMps: 1.01 }), 1200)).toBe(true);
  });

  it('step 4: does not send for exactly 1 m/s speed error', () => {
    expect(shouldSend(last, motion({ speedMps: 1 }), 1200)).toBe(false);
  });

  it.each([
    { distM: 97.99, lateralM: 0, speedMps: 0 },
    { distM: 100, lateralM: -0.31, speedMps: 0 },
  ])('uses absolute errors for current motion %j', (current) => {
    expect(shouldSend(last, motion(current), 1200)).toBe(true);
  });

  it('uses absolute speed error when slowing down', () => {
    const moving = { motion: motion(), atMs: 1000 };
    expect(shouldSend(moving, motion({ distM: 106, speedMps: 8.99 }), 1200)).toBe(true);
  });

  it('step 5: does not send at 2999 ms without errors', () => {
    expect(shouldSend(last, last.motion, 3999)).toBe(false);
  });

  it('compares distance with the prediction, rather than the last distance', () => {
    const moving = { motion: motion(), atMs: 1000 };
    const current = motion({ distM: predictDistM(moving.motion, 1000) });
    expect(current.distM).toBe(130);
    expect(shouldSend(moving, current, 2000)).toBe(false);
  });

  it('treats a backwards clock as within the minimum interval before examining errors', () => {
    expect(shouldSend(last, motion({ distM: 1000, lateralM: 5, speedMps: 50 }), 999)).toBe(false);
  });

  it('never sends earlier than 200 ms after a defined last send', () => {
    fc.assert(
      fc.property(
        fc.option(fc.record({ motion: motionArb, atMs: fc.integer({ min: 0, max: 100_000 }) }), {
          nil: undefined,
        }),
        motionArb,
        fc.integer({ min: 0, max: 110_000 }),
        (previous, current, nowMs) => {
          if (shouldSend(previous, current, nowMs) && previous !== undefined) {
            expect(nowMs - previous.atMs).toBeGreaterThanOrEqual(200);
          }
        },
      ),
    );
  });

  it('sends only three heartbeats after the initial send over 10 seconds at 16 ms steps', () => {
    const initial = motion();
    let previous: { motion: RideMotion; atMs: number } | undefined;
    const sentAt: number[] = [];
    for (let nowMs = 0; nowMs <= 10_000; nowMs += 16) {
      const current = { ...initial, distM: predictDistM(initial, nowMs) };
      if (shouldSend(previous, current, nowMs)) {
        sentAt.push(nowMs);
        previous = { motion: current, atMs: nowMs };
      }
    }
    // ceil(3000 / 16) × 16 = 3008; 4 × 3008 is beyond 10 seconds.
    expect(sentAt).toEqual([0, 3008, 6016, 9024]);
    expect(sentAt.slice(1)).toHaveLength(3);
    expect(sentAt).toHaveLength(4);
  });
});

describe('pushSample (group-sync-design §2.2)', () => {
  it.each([
    { atMs: 6001, reset: true },
    { atMs: 6000, reset: false },
  ])('resets seq 1200 to 0 only beyond 6000 ms (receipt $atMs)', ({ atMs, reset }) => {
    const first = sample(0, 1200);
    const track = Object.freeze([first]);
    const next = sample(atMs, 0, { distM: 500 });
    const result = pushSample(track, next);
    expect(result).toEqual(reset ? [next] : [first]);
    expect(result).not.toBe(track);
    expect(track).toEqual([first]);
    expect(next).toEqual(sample(atMs, 0, { distM: 500 }));
  });

  it.each([
    { atMs: 11001, reset: true, reversed: false },
    { atMs: 10999, reset: false, reversed: false },
    { atMs: 11001, reset: true, reversed: true },
    { atMs: 10999, reset: false, reversed: true },
  ])(
    'measures reset silence from the maximum receipt time (receipt $atMs, reversed $reversed)',
    ({ atMs, reset, reversed }) => {
      // The maximum receipt time must win over array order and maximum seq.
      const first = sample(0, 1200);
      const latest = sample(5000, 1199);
      const input = reversed ? [latest, first] : [first, latest];
      const track = Object.freeze([...input]);
      const next = sample(atMs, 0, { distM: 500 });
      const result = pushSample(track, next);
      expect(result).toEqual(reset ? [next] : [first, latest]);
      expect(result).not.toBe(track);
      expect(track).toEqual(input);
    },
  );

  it('appends a higher seq within the reset window without mutating input', () => {
    const first = sample(0, 1200);
    const track = Object.freeze([first]);
    const next = sample(5000, 1201, { distM: 250 });
    expect(pushSample(track, next)).toEqual([first, next]);
    expect(track).toEqual([first]);
  });

  it('returns a new sorted array without mutating frozen input or sample', () => {
    const first = Object.freeze({ ...sample(1200, 0), motion: Object.freeze(motion()) });
    const next = Object.freeze({ ...sample(1000, 1), motion: Object.freeze(motion()) });
    const track = Object.freeze([first]);
    const result = pushSample(track, next);
    expect(result).not.toBe(track);
    expect(result).toEqual([next, first]);
    expect(track).toEqual([first]);
    expect(next).toEqual(sample(1000, 1));
  });

  it.each([3, 4])('drops seq %s at or below the maximum, even at a newer receipt time', (seq) => {
    const track = Object.freeze([sample(1000, 4), sample(1200, 2)]);
    const result = pushSample(track, sample(1400, seq));
    expect(result).toEqual(track);
    expect(result).not.toBe(track);
  });

  it('retains exactly seq 5..14 after fifteen increasing samples', () => {
    let track: Track = [];
    for (let seq = 0; seq < 15; seq++) track = pushSample(track, sample(seq * 200, seq));
    expect(track).toHaveLength(10);
    expect(track.map((entry: TrackSample) => entry.seq)).toEqual([
      5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
    ]);
  });

  it('retains the newest receipt times when an accepted higher seq has an older time', () => {
    const track = Array.from({ length: 10 }, (_, seq) => sample(1000 + seq * 200, seq));
    expect(pushSample(track, sample(900, 10))).toEqual(track);
  });
});

describe('sampleTrack (group-sync-design §2.2)', () => {
  it('returns null for an empty track', () => {
    expect(sampleTrack([], 1350)).toBeNull();
  });

  it.each([1000, 1250])(
    'returns the first motion when delayed time is before or at it (%s)',
    (nowMs) => {
      const first = sample(1000, 0);
      expect(sampleTrack([first, sample(1200, 1)], nowMs)).toEqual(first.motion);
    },
  );

  it('interpolates all four fields at t = 1350 - 250 = 1100 ms', () => {
    const track = [
      sample(1000, 0, { distM: 0, lateralM: 0, speedMps: 10, leanRad: 0 }),
      sample(1200, 1, { distM: 60, lateralM: 1, speedMps: 20, leanRad: 0.2 }),
    ];
    expect(sampleTrack(track, 1350)).toEqual({
      distM: 30,
      lateralM: 0.5,
      speedMps: 15,
      leanRad: 0.1,
    });
  });

  it('selects the later sample at a duplicated receipt time inside the track', () => {
    const later = sample(1200, 2, { distM: 80, lateralM: 1, speedMps: 20, leanRad: 0.2 });
    const track = [sample(1000, 0), sample(1200, 1), later, sample(1400, 3)];
    expect(sampleTrack(track, 1450)).toEqual(later.motion);
  });

  it('extrapolates 500 ms by 10 × 3 × 0.5 = 15 m, preserving the other fields', () => {
    const last = sample(1000, 0, { lateralM: -0.5, leanRad: 0.2 });
    expect(sampleTrack([last], 1750)).toEqual({ ...last.motion, distM: 115 });
  });

  it('caps extrapolation at 4000 ms even when delayed time is 10000 ms later', () => {
    const last = sample(1000, 0);
    expect(sampleTrack([last], 11250)).toEqual({ ...last.motion, distM: 220 });
  });

  it('extrapolates a full 3000 ms heartbeat by 10 × 3 × 3 = 90 m', () => {
    const last = sample(1000, 0);
    expect(sampleTrack([last], 4250)).toEqual({ ...last.motion, distM: 190 });
  });

  it('clamps a negative input distance to zero', () => {
    const result = sampleTrack([sample(1000, 0, { distM: -10, speedMps: 0 })], 1750);
    expect(result).toEqual(motion({ distM: 0, speedMps: 0 }));
  });

  it('always returns nonnegative distance for a nonempty valid track', () => {
    fc.assert(
      fc.property(
        fc.array(motionArb, { minLength: 1, maxLength: 10 }),
        fc.integer({ min: 0, max: 10_000 }),
        (motions, nowMs) => {
          const track = motions.map((value, seq) => ({
            atMs: 1000 + seq * 200,
            seq,
            motion: value,
          }));
          const result = sampleTrack(track, nowMs);
          expect(result).not.toBeNull();
          if (result !== null) expect(result.distM).toBeGreaterThanOrEqual(0);
        },
      ),
    );
  });

  it('interpolates uniform motion within 1e-6 m of the true delayed position', () => {
    fc.assert(
      fc.property(
        motionArb,
        fc.integer({ min: 2, max: 10 }),
        fc.integer({ min: 0, max: 10_000 }),
        fc.integer({ min: 0, max: 1000 }),
        (initial, count, startMs, fraction) => {
          const track = Array.from({ length: count }, (_, seq) => ({
            atMs: startMs + seq * 200,
            seq,
            motion: { ...initial, distM: initial.distM + initial.speedMps * 3 * seq * 0.2 },
          }));
          const elapsedMs = ((count - 1) * 200 * fraction) / 1000;
          const result = sampleTrack(track, startMs + elapsedMs + 250);
          const expected = initial.distM + (initial.speedMps * 3 * elapsedMs) / 1000;
          expect(result).not.toBeNull();
          if (result !== null) {
            expect(Math.abs(result.distM - expected)).toBeLessThan(1e-6);
            expect(result.lateralM).toBe(initial.lateralM);
            expect(result.speedMps).toBe(initial.speedMps);
            expect(result.leanRad).toBe(initial.leanRad);
          }
        },
      ),
    );
  });
});

// Schedule by send time; only deliver packets whose fixed latency has elapsed.
function uniformRideFrames(speedMps: number, latencyMs: number) {
  let last: { motion: RideMotion; atMs: number } | undefined;
  let track: Track = [];
  let seq = 0;
  const pending: TrackSample[] = [];
  const frames: { nowMs: number; distM: number; trueDistM: number; delayedDistM: number }[] = [];
  for (let nowMs = 0; nowMs <= 12_000; nowMs += 16) {
    const trueDistM = (speedMps * SPEED_SCALE * nowMs) / 1000;
    const current = motion({ distM: trueDistM, speedMps });
    if (shouldSend(last, current, nowMs)) {
      pending.push({ atMs: nowMs + latencyMs, seq: seq++, motion: current });
      last = { motion: current, atMs: nowMs };
    }
    while (pending[0] !== undefined && pending[0].atMs <= nowMs) {
      const arrived = pending.shift();
      if (arrived === undefined) throw new Error('Expected a queued packet');
      track = pushSample(track, arrived);
    }
    const estimated = sampleTrack(track, nowMs);
    if (estimated === null) {
      if (nowMs >= latencyMs) throw new Error('Expected the initial packet to have arrived');
      continue;
    }
    frames.push({
      nowMs,
      distM: estimated.distM,
      trueDistM,
      delayedDistM: (speedMps * SPEED_SCALE * (nowMs - SYNC_INTERP_DELAY_MS - latencyMs)) / 1000,
    });
  }
  return frames;
}

const uniformSpeedArb = fc.double({ min: 0, max: 25, noNaN: true, noDefaultInfinity: true });
const latencyArb = fc.integer({ min: 0, max: 200 });
const uniformRideOptions = {
  seed: 20261119,
  numRuns: 100,
  endOnFailure: true,
  examples: [
    [25, 200],
    [0, 0],
    [10, 0],
  ],
};

describe('uniform multiplayer ride acceptance (§2.1–2.3)', () => {
  it('keeps every frame from 1000 ms within 3 m of the true delayed position for 12 s', () => {
    fc.assert(
      fc.property(uniformSpeedArb, latencyArb, (speedMps, latencyMs) => {
        for (const frame of uniformRideFrames(speedMps, latencyMs)) {
          if (frame.nowMs >= 1000) {
            expect(Math.abs(frame.distM - frame.delayedDistM)).toBeLessThanOrEqual(3);
          }
        }
      }),
      uniformRideOptions,
    );
  });

  it('never warns over 12 s for equal-speed riders truly 1900 m apart', () => {
    fc.assert(
      fc.property(uniformSpeedArb, latencyArb, (speedMps, latencyMs) => {
        let previous = new Set<string>();
        for (const frame of uniformRideFrames(speedMps, latencyMs)) {
          // Local rider leads by 1900 m; the remote rider uses the received track.
          previous = lagWarnings(
            { userId: 'self', distM: frame.trueDistM + 1900 },
            [{ userId: USER, distM: frame.distM }],
            previous,
          );
          expect([...previous]).toEqual([]);
        }
      }),
      uniformRideOptions,
    );
  });
});
