import { describe, expect, it } from 'vitest';
import { RideSnapshotSchema } from '../index.ts';

const base = {
  userId: '11111111-1111-4111-8111-111111111111',
  seq: 0,
  distM: 100,
  lateralM: 0,
  speedMps: 10,
  leanRad: 0,
};

describe('passenger load wire contract', () => {
  it('accepts legacy packets without a load or tandem fields', () => {
    expect(RideSnapshotSchema.parse(base)).toEqual(base);
  });
  it.each([0, 200])('retains boundary load %s from a passenger', (passengerLoadKg) => {
    const packet = { ...base, tandemEpoch: 3, passengerLoadKg };
    const result = RideSnapshotSchema.safeParse(packet);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toEqual(packet);
  });
  it.each([200.01, -0.01, NaN, Infinity, '20'])(
    'rejects invalid load %s with a schema error',
    (passengerLoadKg) => {
      const result = RideSnapshotSchema.safeParse({ ...base, tandemEpoch: 3, passengerLoadKg });
      expect(result.success).toBe(false);
      if (result.success) return;
      expect(result.error.name).toBe('ZodError');
      expect(result.error.message).toContain('passengerLoadKg');
    },
  );
  it.each([
    { passengerLoadKg: 20 },
    { tandemEpoch: 3, passengerLoadKg: 20, passengerId: base.userId },
  ])('rejects load outside the passenger role: %j', (fields) => {
    const result = RideSnapshotSchema.safeParse({ ...base, ...fields });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.name).toBe('ZodError');
    expect(result.error.issues.length).toBeGreaterThan(0);
  });
});
