import { expect, it } from 'vitest';
import { GROUP_ACTIVITIES } from '@phuot/shared';
import { vi } from './vi';
import { en } from './en';

// RemoteRiders.rename renders a second status line for every activity except riding.
const labelledActivities = GROUP_ACTIVITIES.filter((activity) => activity !== 'riding');

it.each(['refueling', 'resting'])(
  'includes the new labelled activity %s in the protocol',
  (activity) => {
    expect(GROUP_ACTIVITIES).toContain(activity);
  },
);

it.each(Object.entries({ vi, en }))(
  '%s translates every remote rider activity label',
  (_locale, messages) => {
    const dictionary: Readonly<Record<string, string>> = messages;
    for (const activity of labelledActivities) {
      const key = `group.activity.${activity}`;
      expect(dictionary[key], key).toEqual(expect.stringMatching(/\S/));
    }
  },
);

it.each([
  ['vi', vi, 'Đang đổ xăng', 'Đang nghỉ chân'],
  ['en', en, 'Refueling', 'Resting'],
] as const)(
  '%s uses the agreed refueling and resting labels',
  (_locale, messages, refueling, resting) => {
    const dictionary: Readonly<Record<string, string>> = messages;
    expect(dictionary['group.activity.refueling']).toBe(refueling);
    expect(dictionary['group.activity.resting']).toBe(resting);
  },
);
