import { expect, it } from 'vitest';
import { upcomingPoi } from './upcoming.ts';

it('selects the nearest strictly forward POI from unsorted input without mutation', () => {
  const near = { distM: 101, offsetM: 90, name: 'near' };
  const pois = Object.freeze([
    { distM: 300, offsetM: 0 },
    near,
    { distM: 100, offsetM: 0 },
    { distM: 99, offsetM: 0 },
  ]);
  expect(upcomingPoi(pois, 100)).toBe(near);
});
it('includes the default 300 m boundary and excludes points beyond it', () => {
  const poi = { distM: 400, offsetM: 0 };
  expect(upcomingPoi([poi], 100)).toBe(poi);
  expect(upcomingPoi([poi], 99)).toBeUndefined();
});
it('supports custom and empty windows', () => {
  const poi = { distM: 120, offsetM: 0 };
  expect(upcomingPoi([poi], 100, 20)).toBe(poi);
  expect(upcomingPoi([poi], 100, 19)).toBeUndefined();
  expect(upcomingPoi([poi], 100, 0)).toBeUndefined();
  expect(upcomingPoi([], 100)).toBeUndefined();
});
it('breaks distance ties by the smaller lateral offset', () => {
  const near = { distM: 150, offsetM: 2 };
  expect(upcomingPoi([{ distM: 150, offsetM: 20 }, near], 100)).toBe(near);
});
