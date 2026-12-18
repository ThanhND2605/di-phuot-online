import { expect, it } from 'vitest';
import { z } from 'zod';
import * as shared from '../index.ts';

const support = { rentalId: 'yen-minh-rental', readyAtClockMin: 600.5 };
it.each(['waiting-support', 'support-ride'])('R6 preserves booking in %s', (status) => {
  const save = { status, support };
  expect(shared.TandemSaveSchema.parse(save)).toEqual(save);
});
it.each(['riding', 'walking', 'rented'])('R6 rejects booking in %s', (status) => {
  expect(() => shared.TandemSaveSchema.parse({ status, support })).toThrow(z.ZodError);
});
it.each([
  { readyAtClockMin: 600 },
  { rentalId: 'yen-minh-rental' },
  { ...support, readyAtClockMin: Infinity },
  { ...support, readyAtClockMin: NaN },
  { ...support, rentalId: 1 },
])('R6 rejects malformed booking %j', (booking) => {
  expect(() =>
    shared.TandemSaveSchema.parse({ status: 'waiting-support', support: booking }),
  ).toThrow(z.ZodError);
});
it.each(['waiting-support', 'support-ride'])(
  'R6 legacy %s saves remain valid without booking',
  (status) => {
    expect(shared.TandemSaveSchema.parse({ status })).toEqual({ status });
  },
);
