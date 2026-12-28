import { expect, it } from 'vitest';
import { defaultMotorbike, difficulties, economy, haGiangPois, haGiangRoute } from '@phuot/content';
import type { RideState } from '@phuot/shared';
import { SimSession } from './sim-session';
import { tripUrl } from './trip-url';

const cases = [
  // query, preparing, persistent, groupPersistent, title
  ['', true, true, true, true],
  ['utm_source=zalo&fbclid=abc', true, true, true, true],
  ['title=1', true, true, true, true],
  ['net=local', true, false, true, false],
  ['net=local&title=1', true, false, true, true],
  ['skipPrep=0', true, false, false, false],
  ['km=3&skipPrep=0', true, false, false, false],
  ['km=3&skipPrep=0&title=1', true, false, false, true],
  ['skipPrep=1', false, false, false, false],
  ['skipPrep=1&title=1', false, false, false, false],
  ['km=0', false, false, false, false],
  ['km=0&title=1', false, false, false, false],
  ['fly=1', false, false, false, false],
  ['hour=9', false, false, false, false],
  ['season=hoa-dao', true, false, false, false],
  ['segment=lung-cu-cot-co', true, true, true, false],
  ['cutscene=x', true, true, true, false],
] as const;

it.each(cases)(
  '"%s": preparing %s, saves %s, group saves %s, title screen %s',
  (query, preparing, persistent, groupPersistent, title) => {
    expect(tripUrl(new URLSearchParams(query))).toEqual({
      preparing,
      persistent,
      groupPersistent,
      title,
    });
  },
);

it.each(cases)('agrees with the ride session about "%s"', (query) => {
  const ride: RideState = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(query),
    ride,
    { economy, haGiangPois },
    haGiangRoute,
    { write: () => true, writeGroup: () => true },
  );
  const url = tripUrl(new URLSearchParams(query));
  expect(session.preparing).toBe(url.preparing);
  expect(session.persistent).toBe(url.persistent);
  expect(session.groupPersistent).toBe(url.groupPersistent);
});
