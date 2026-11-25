import { expect, it } from 'vitest';
import { ReadinessFrontier } from '../index.ts';

it('retains rejected reverse progress across shorter frames and segment changes until ready', () => {
  const frontier = new ReadinessFrontier();
  const reverse = { segmentId: 'branch', distM: 80, dir: -1 as const, odometerM: 120 };
  expect(frontier.requirePosition(reverse)).toEqual(reverse);
  frontier.resolve(false);
  expect(frontier.requirePosition({ ...reverse, distM: 90, odometerM: 110 })).toEqual(reverse);
  const crossed = { segmentId: 'main', distM: 9000, dir: 1 as const, odometerM: 210 };
  expect(frontier.requirePosition(crossed)).toEqual(crossed);
  expect(frontier.requirePosition(reverse)).toEqual(crossed);
  frontier.resolve(true);
  expect(frontier.requirePosition(reverse)).toEqual(reverse);
});
