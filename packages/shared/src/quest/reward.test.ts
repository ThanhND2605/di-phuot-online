import { expect, it } from 'vitest';
import { questRewardVnd } from './logic.ts';

it.each([
  [55000, 28000],
  [60000, 30000],
])('rounds damaged reward %i up to %i', (rewardVnd, expected) => {
  expect(questRewardVnd({ rewardVnd }, true)).toBe(expected);
});
it.each([55000, 60000])('preserves undamaged reward %i', (rewardVnd) => {
  expect(questRewardVnd({ rewardVnd }, false)).toBe(rewardVnd);
});
