import { describe, expect, it } from 'vitest';
import { parseCutscene } from '../cutscene/schema.ts';
import { rideActivity } from './activity.ts';

// Parse the public data boundary so future activities remain type-safe before implementation.
function inputFor(groupActivity: string): Parameters<typeof rideActivity>[0] {
  const position = { right: 0, up: 0, forward: 0 };
  const scene = parseCutscene({
    id: 'activity-test',
    groupActivity,
    shots: [
      {
        durationS: 3,
        camera: { keyframes: [{ atS: 0, position, lookAt: position }] },
        actors: [],
        subtitles: [],
      },
    ],
  });
  if (scene.groupActivity === undefined) throw new Error('Missing parsed groupActivity');
  return {
    crashTier: null,
    rescue: false,
    cutsceneActivity: scene.groupActivity,
    cutscene: true,
    photo: true,
    paused: true,
  };
}

describe.each(['refueling', 'resting'])('T30 ride activity %s', (activity) => {
  it('uses the cutscene activity ahead of photo and pause', () => {
    expect(rideActivity(inputFor(activity))).toEqual({ activity });
  });

  it('prioritizes finished over rescue, crash and cutscene', () => {
    expect(
      rideActivity({ ...inputFor(activity), finished: true, rescue: true, crashTier: 'heavy' }),
    ).toEqual({ activity: 'finished' });
  });

  it('prioritizes rescue over crash and cutscene', () => {
    expect(rideActivity({ ...inputFor(activity), rescue: true, crashTier: 'heavy' })).toEqual({
      activity: 'rescue',
    });
  });

  it.each(['light', 'scrape', 'heavy'] as const)(
    'prioritizes crash with tier %s over cutscene',
    (crashTier) => {
      expect(rideActivity({ ...inputFor(activity), crashTier })).toEqual({
        activity: 'crash',
        crashTier,
      });
    },
  );
});
