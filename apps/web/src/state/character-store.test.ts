import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_CHARACTER_LOOK, CharacterLookSchema, withGender } from '@phuot/shared';

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

function storage(value: string | null = null) {
  const localStorage = {
    getItem: vi.fn(() => value),
    setItem: vi.fn<(key: string, value: string) => void>(),
  };
  vi.stubGlobal('window', { localStorage });
  return localStorage;
}

it('uses the default when nothing has been saved', async () => {
  const local = storage();
  const { useCharacterStore, CHARACTER_STORAGE_KEY } = await import('./character-store');
  expect(useCharacterStore.getState().look).toEqual(DEFAULT_CHARACTER_LOOK);
  expect(local.getItem).toHaveBeenCalledWith(CHARACTER_STORAGE_KEY);
});

it('reads a complete saved look', async () => {
  const look = { ...withGender(DEFAULT_CHARACTER_LOOK, 'female'), hairId: 'twin-buns' };
  storage(JSON.stringify(look));
  const { useCharacterStore } = await import('./character-store');
  expect(useCharacterStore.getState().look).toEqual(look);
});

it.each([
  '{invalid',
  JSON.stringify({ ...DEFAULT_CHARACTER_LOOK, gender: 'female', hairId: 'crew' }),
  JSON.stringify({ ...DEFAULT_CHARACTER_LOOK, shirtColor: 'unknown' }),
])('falls back for corrupt data %s', async (value) => {
  storage(value);
  const { useCharacterStore } = await import('./character-store');
  expect(useCharacterStore.getState().look).toEqual(DEFAULT_CHARACTER_LOOK);
});

it('writes valid JSON and restores it on a fresh store load', async () => {
  const local = storage();
  const { useCharacterStore, CHARACTER_STORAGE_KEY } = await import('./character-store');
  const look = withGender(DEFAULT_CHARACTER_LOOK, 'female');
  useCharacterStore.getState().setLook(look);
  expect(local.setItem).toHaveBeenLastCalledWith(CHARACTER_STORAGE_KEY, JSON.stringify(look));
  const call = local.setItem.mock.calls.at(-1);
  // Inspect the persisted bytes as well as state so a future storage format change is caught.
  if (call === undefined) throw new Error('Expected a storage write');
  expect(CharacterLookSchema.parse(JSON.parse(call[1]))).toEqual(look);
  expect(useCharacterStore.getState().look).toEqual(look);
  local.getItem.mockReturnValue(JSON.stringify(look));
  vi.resetModules();
  const reloaded = await import('./character-store');
  expect(reloaded.useCharacterStore.getState().look).toEqual(look);
});

it.each(['getter', 'methods'] as const)(
  'keeps updates in memory when storage %s throws',
  async (failure) => {
    const local = storage();
    if (failure === 'getter') {
      vi.stubGlobal('window', {
        get localStorage() {
          throw new Error('Privacy');
        },
      });
    } else {
      local.getItem.mockImplementation(() => {
        throw new Error('Read denied');
      });
      local.setItem.mockImplementation(() => {
        throw new Error('Quota');
      });
    }
    const { useCharacterStore } = await import('./character-store');
    expect(useCharacterStore.getState().look).toEqual(DEFAULT_CHARACTER_LOOK);
    const look = withGender(DEFAULT_CHARACTER_LOOK, 'female');
    expect(() => useCharacterStore.getState().setLook(look)).not.toThrow();
    expect(useCharacterStore.getState().look).toEqual(look);
  },
);
