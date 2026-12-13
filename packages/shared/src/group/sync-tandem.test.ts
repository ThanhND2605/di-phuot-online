import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import * as shared from '../index.ts';

const legacy = {
  userId: '11111111-1111-4111-8111-111111111111',
  seq: 0,
  distM: 0,
  lateralM: 0,
  speedMps: 0,
  leanRad: 0,
};
const passengerId = '22222222-2222-4222-8222-222222222222';
describe('T31 D3 tandem snapshots', () => {
  it('preserves legacy snapshot without inserting tandem fields', () => {
    const parsed = shared.RideSnapshotSchema.parse(legacy);
    expect(parsed).toEqual(legacy);
    expect(Object.hasOwn(parsed, 'passengerId')).toBe(false);
    expect(Object.hasOwn(parsed, 'tandemEpoch')).toBe(false);
  });
  it.each([0, 1, 100])('preserves passenger and epoch %s', (tandemEpoch) => {
    const snapshot = { ...legacy, passengerId, tandemEpoch };
    expect(shared.RideSnapshotSchema.parse(snapshot)).toEqual(snapshot);
  });
  it('allows epoch without passenger for a driver after separation', () => {
    const snapshot = { ...legacy, tandemEpoch: 1 };
    expect(shared.RideSnapshotSchema.parse(snapshot)).toEqual(snapshot);
  });
  it.each([
    { passengerId },
    { passengerId: 'bad', tandemEpoch: 0 },
    ...[-1, 0.5, Infinity, NaN, '0'].map((tandemEpoch) => ({ passengerId, tandemEpoch })),
  ])('rejects invalid tandem fields %j with ZodError', (fields) => {
    expect(() => shared.RideSnapshotSchema.parse({ ...legacy, ...fields })).toThrow(ZodError);
  });
  it.each(['walking', 'waiting-support', 'support-ride'])('supports activity %s', (activity) => {
    const snapshot = { ...legacy, activity };
    expect(shared.RideSnapshotSchema.parse(snapshot)).toEqual(snapshot);
  });
  it('appends stranded activities immediately before finished preserving original order', () => {
    expect(shared.GROUP_ACTIVITIES).toEqual([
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
  });
});
