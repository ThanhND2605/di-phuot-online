import { describe, expect, it } from 'vitest';
import { rideActivity } from './activity.ts';
import { GROUP_ACTIVITIES, RideSnapshotSchema, type GroupActivity } from './sync.ts';

type Input = Parameters<typeof rideActivity>[0];
const base: Input = {
  crashTier: null,
  rescue: false,
  cutsceneActivity: null,
  cutscene: false,
  photo: false,
  paused: false,
};
const cases: { name: string; input: Partial<Input>; activity: GroupActivity }[] = [
  { name: 'rescue', input: { rescue: true }, activity: 'rescue' },
  { name: 'crash', input: { crashTier: 'heavy' }, activity: 'crash' },
  { name: 'cutscene', input: { cutscene: true, cutsceneActivity: 'eating' }, activity: 'eating' },
  { name: 'photo', input: { photo: true }, activity: 'photo' },
  { name: 'paused', input: { paused: true }, activity: 'busy' },
  { name: 'riding', input: {}, activity: 'riding' },
];

describe('T22F finished activity priority', () => {
  it.each(cases)('finished wins over $name and clears crashTier', ({ input }) => {
    expect(rideActivity({ ...base, ...input, finished: true })).toEqual({ activity: 'finished' });
  });
  it('finished wins with rescue, crash, cutscene, photo and pause all active', () => {
    expect(
      rideActivity({
        crashTier: 'heavy',
        rescue: true,
        cutsceneActivity: 'repairing',
        cutscene: true,
        photo: true,
        paused: true,
        finished: true,
      }),
    ).toEqual({ activity: 'finished' });
  });
  for (const finished of [false, undefined]) {
    it.each(cases)(`finished=${String(finished)} preserves $name`, ({ input, activity }) => {
      const result = rideActivity({
        ...base,
        ...input,
        ...(finished === undefined ? {} : { finished }),
      });
      expect(result).toEqual(
        activity === 'crash' ? { activity, crashTier: 'heavy' } : { activity },
      );
    });
  }
  it('appends finished to the activity vocabulary', () => {
    expect(GROUP_ACTIVITIES.at(-1)).toBe('finished');
  });
  it('accepts a finished snapshot without crashTier', () => {
    const snapshot = {
      userId: '11111111-1111-4111-8111-111111111111',
      seq: 0,
      distM: 4,
      lateralM: 0,
      speedMps: 0,
      leanRad: 0,
      segmentId: 'main',
      dir: -1,
      activity: 'finished',
    };
    expect(RideSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    expect(RideSnapshotSchema.parse(snapshot)).not.toHaveProperty('crashTier');
  });
});
