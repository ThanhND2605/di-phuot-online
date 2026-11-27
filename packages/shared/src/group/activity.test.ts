import { describe, expect, it } from 'vitest';
import { rideActivity } from './activity.ts';
import type { CrashTier } from '../sim/crash.ts';
import type { CutsceneGroupActivity } from '../cutscene/schema.ts';
import type { GroupActivity } from './sync.ts';

type Input = Parameters<typeof rideActivity>[0];
const base: Input = {
  crashTier: null,
  rescue: false,
  cutsceneActivity: null,
  cutscene: false,
  photo: false,
  paused: false,
};
function expectActivity(overrides: Partial<Input>, activity: GroupActivity) {
  const result = rideActivity({ ...base, ...overrides });
  expect(result).toEqual({ activity });
  expect(result).not.toHaveProperty('crashTier');
}
describe('E5 ride activity priority', () => {
  it('rescue wins over crash and every lower priority activity', () => {
    expectActivity(
      {
        rescue: true,
        crashTier: 'heavy',
        cutscene: true,
        cutsceneActivity: 'eating',
        photo: true,
        paused: true,
      },
      'rescue',
    );
  });
  it('rescue alone', () => expectActivity({ rescue: true }, 'rescue'));
  it.each(['light', 'scrape', 'heavy'] as const)(
    'crash preserves tier %s over cutscene, photo and pause',
    (crashTier: CrashTier) => {
      expect(
        rideActivity({
          ...base,
          crashTier,
          cutscene: true,
          cutsceneActivity: 'repairing',
          photo: true,
          paused: true,
        }),
      ).toEqual({ activity: 'crash', crashTier });
    },
  );
  it.each(['eating', 'repairing', 'sleeping', 'first-aid', 'rescue'] as const)(
    'cutscene maps %s over photo and pause',
    (cutsceneActivity: CutsceneGroupActivity) => {
      expectActivity(
        { cutscene: true, cutsceneActivity, photo: true, paused: true },
        cutsceneActivity,
      );
    },
  );
  it('cutscene without activity is busy over photo and pause', () => {
    expectActivity({ cutscene: true, photo: true, paused: true }, 'busy');
  });
  it('inactive cutscene metadata does not override photo', () => {
    expectActivity({ cutsceneActivity: 'eating', photo: true }, 'photo');
  });
  it('photo wins over paused', () => expectActivity({ photo: true, paused: true }, 'photo'));
  it('photo alone', () => expectActivity({ photo: true }, 'photo'));
  it('paused is busy', () => expectActivity({ paused: true }, 'busy'));
  it('default is riding', () => expectActivity({}, 'riding'));
});
