import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { RideSnapshotSchema, type RideSnapshot } from './sync.ts';

const snapshot = {
  userId: '11111111-1111-4111-8111-111111111111',
  seq: 1,
  distM: 400,
  lateralM: 0,
  speedMps: 10,
  leanRad: 0,
  segmentId: 'main',
  dir: -1,
};

describe('R2-A optional loopVisited snapshot field', () => {
  it('accepts a legacy snapshot without adding a loopVisited field', () => {
    expect(RideSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    expect(Object.hasOwn(RideSnapshotSchema.parse(snapshot), 'loopVisited')).toBe(false);
  });

  it.each([true, false])(
    'preserves boolean loopVisited=%s in the parsed snapshot',
    (loopVisited) => {
      const parsed: RideSnapshot = RideSnapshotSchema.parse({ ...snapshot, loopVisited });
      expect(parsed).toEqual({ ...snapshot, loopVisited });
      expect(parsed.loopVisited).toBe(loopVisited);
    },
  );

  it.each(['true', 'false', 0, 1, null, {}, []])(
    'rejects nonboolean loopVisited=%j with a Zod error',
    (loopVisited) => {
      const parse = () => RideSnapshotSchema.parse({ ...snapshot, loopVisited });
      expect(parse).toThrow(z.ZodError);
      const result = RideSnapshotSchema.safeParse({ ...snapshot, loopVisited });
      if (result.success) throw new Error('Expected invalid loopVisited to fail parsing');
      expect(result.error.issues).toEqual([
        expect.objectContaining({ code: 'invalid_type', path: ['loopVisited'] }),
      ]);
    },
  );

  it('remains strict for unknown fields even when loopVisited is valid', () => {
    expect(() => RideSnapshotSchema.parse({ ...snapshot, loopVisited: true, extra: true })).toThrow(
      z.ZodError,
    );
    const result = RideSnapshotSchema.safeParse({ ...snapshot, loopVisited: true, extra: true });
    if (result.success) throw new Error('Expected unknown field to fail strict parsing');
    expect(result.error.issues).toEqual([
      expect.objectContaining({ code: 'unrecognized_keys', keys: ['extra'] }),
    ]);
  });
});
