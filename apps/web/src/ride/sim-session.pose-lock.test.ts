import { afterEach, expect, it } from 'vitest';
import {
  defaultMotorbike,
  difficulties,
  economy,
  haGiangPois,
  haGiangRoute,
  photoOptions,
} from '@phuot/content';
import { SimSession } from './sim-session';
import { useGameStore } from '../state/game-store';

afterEach(() => useGameStore.setState(null, true));

it('guards all setPhotoPose callers with the live lock and resumes changes after unlocking', () => {
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams('seed=1&skipPrep=1'),
    { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 },
    { economy, haGiangPois },
    haGiangRoute,
  );
  session.enterPhoto();
  const original = session.photo;
  const alternative = photoOptions.poses.find((pose) => pose.id !== original?.poseId);
  if (!original || !alternative) throw new Error('Photo mode needs two poses');
  let locked = true;
  session.photoPoseLocked = () => locked;
  session.setPhotoPose(alternative.id);
  expect(session.photo).toBe(original);
  expect(useGameStore.getState()?.session.photo).toBe(original);
  locked = false;
  session.setPhotoPose(alternative.id);
  expect(session.photo?.poseId).toBe(alternative.id);
  expect(useGameStore.getState()?.session.photo?.poseId).toBe(alternative.id);
  locked = true;
  session.setPhotoPose(original.poseId);
  expect(session.photo?.poseId).toBe(alternative.id);
});
