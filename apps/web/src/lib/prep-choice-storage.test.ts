import { afterEach, expect, it, vi } from 'vitest';
import type { PrepChoice } from '@phuot/shared';
import { loadPrepChoice, PREP_CHOICE_KEY, savePrepChoice } from './prep-choice-storage';
import { SAVE_KEY } from './save-storage';

const choice: PrepChoice = {
  difficultyId: 'real',
  bikeId: 'xr150',
  inventory: { water: 2, raincoat: 1 },
  maintain: ['brake'],
};
function storage() {
  const entries = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      entries.set(key, value);
    },
  };
  vi.stubGlobal('window', { localStorage });
  return { entries, localStorage };
}
afterEach(() => vi.unstubAllGlobals());

it('reads back the last choice and never touches the running trip', () => {
  const { entries } = storage();
  entries.set(SAVE_KEY, 'trip');
  expect(loadPrepChoice()).toBeNull();
  expect(savePrepChoice(choice)).toBe(true);
  expect(loadPrepChoice()).toEqual(choice);
  expect(PREP_CHOICE_KEY).not.toBe(SAVE_KEY);
  expect(entries.get(SAVE_KEY)).toBe('trip');
});

it.each(['{broken', 'null', '[]', '{"difficultyId":"phuot"}', '{"bikeId":"tank"}'])(
  'treats stored rubbish as never having played: %s',
  (raw) => {
    const { entries } = storage();
    entries.set(PREP_CHOICE_KEY, raw);
    expect(loadPrepChoice()).toBeNull();
  },
);

it.each([undefined, {}])('works without browser storage (%s)', (value) => {
  vi.stubGlobal('window', value);
  expect(loadPrepChoice()).toBeNull();
  expect(savePrepChoice(choice)).toBe(false);
});

it('survives storage that is denied or full', () => {
  vi.stubGlobal('window', {
    get localStorage() {
      throw new Error('Denied');
    },
  });
  expect(loadPrepChoice()).toBeNull();
  expect(savePrepChoice(choice)).toBe(false);
  const { localStorage } = storage();
  vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
    throw new Error('Quota');
  });
  expect(savePrepChoice(choice)).toBe(false);
});
