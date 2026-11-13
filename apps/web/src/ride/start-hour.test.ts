import { expect, it } from 'vitest';
import { parseStartHour } from './start-hour';

it.each([0, 7, 23])('parses valid start hour %i', (hour) => {
  expect(parseStartHour(String(hour))).toBe(hour);
});

it.each([null, '', ' ', 'noon', '7.5', '-1', '24', 'Infinity', 'NaN'])(
  'rejects invalid start hour %s',
  (value) => {
    expect(parseStartHour(value)).toBeUndefined();
  },
);
