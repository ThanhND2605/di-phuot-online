import { afterEach, expect, it } from 'vitest';
import {
  cutscenes,
  defaultMotorbike,
  difficulties,
  economy,
  haGiangPois,
  haGiangRoute,
} from '@phuot/content';
import { SimSession } from './sim-session';
import { useGameStore } from '../state/game-store';

afterEach(() => useGameStore.setState(null, true));

it('pauses presentation without advancing simulation or changing the moving bike', () => {
  const ride = { distM: 0, lateralM: 0, speedMps: 8, leanRad: 0 };
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams('km=0'),
    ride,
    { economy, haGiangPois, cutscenes },
    haGiangRoute,
  );
  const before = structuredClone(session.state);
  const bike = { ...ride };
  expect(session.playCutscene('missing')).toBe(false);
  expect(session.paused).toBe(false);
  expect(session.cutscene).toBeUndefined();
  expect(session.playCutscene('nghi-chan')).toBe(true);
  expect(session.paused).toBe(true);
  session.commit(ride, { ...ride, distM: 30 }, 1, 0, 0);
  expect(session.state).toEqual(before);
  expect(ride).toEqual(bike);
  expect(session.playCutscene('nghi-chan')).toBe(false);
  session.toggleBackpack();
  session.enterPhoto();
  expect(session.backpack).toBe(false);
  expect(session.photo).toBeUndefined();
  session.endCutscene();
  expect(session.paused).toBe(false);
  expect(session.state).toEqual(before);
  expect(ride).toEqual(bike);
  session.endCutscene();
  expect(session.paused).toBe(false);
});
