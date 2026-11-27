import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { en } from './en';
import { vi as vietnamese } from './vi';
import { detectLocale } from './locale-store';

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('navigator', { languages: ['vi-VN'], language: 'vi-VN' });
  vi.stubGlobal('document', { documentElement: { lang: '' } });
});
afterEach(() => vi.unstubAllGlobals());

it.each([
  ['en', 'en'],
  ['vi', 'vi'],
  ['garbage', 'vi'],
  [null, 'vi'],
  [undefined, 'vi'],
] as const)('detects locale from storage %s', (stored, expected) => {
  expect(detectLocale(stored)).toBe(expected);
});

function storage(value: string | null = null) {
  const localStorage = {
    getItem: vi.fn(() => value),
    setItem: vi.fn(),
  };
  vi.stubGlobal('window', { localStorage });
  return localStorage;
}

it.each(['vi', 'en'] as const)(
  'initializes from persisted %s ahead of browser preference',
  async (value) => {
    const local = storage(value);
    vi.stubGlobal('navigator', { languages: ['en-US'], language: 'en-US' });
    const store = await import('./locale-store');
    expect(store.getLocale()).toBe(value);
    expect(local.getItem).toHaveBeenCalledWith(store.LOCALE_STORAGE_KEY);
    expect(document.documentElement.lang).toBe(value);
  },
);

it('defaults to Vietnamese with an en-US browser and no stored choice', async () => {
  storage();
  vi.stubGlobal('navigator', { languages: ['en-US'], language: 'en-US' });
  const store = await import('./locale-store');
  expect(store.getLocale()).toBe('vi');
});

it('catches denied storage access and keeps the default in memory', async () => {
  vi.stubGlobal('window', {
    get localStorage() {
      throw new Error('Denied');
    },
  });
  vi.stubGlobal('navigator', { languages: ['en-US'], language: 'en-US' });
  const store = await import('./locale-store');
  expect(store.getLocale()).toBe('vi');
  expect(() => store.setLocale('en')).not.toThrow();
  expect(store.getLocale()).toBe('en');
  expect(document.documentElement.lang).toBe('en');
});

it('catches storage read and write method errors', async () => {
  const local = storage();
  local.getItem.mockImplementation(() => {
    throw new Error('Denied');
  });
  local.setItem.mockImplementation(() => {
    throw new Error('Quota exceeded');
  });
  const store = await import('./locale-store');
  const { t } = await import('./index');
  expect(store.getLocale()).toBe('vi');
  expect(() => store.setLocale('en')).not.toThrow();
  expect(t('prep.title')).toBe(en['prep.title']);
});

it('persists changes, updates document language and translates with current or explicit locale', async () => {
  const local = storage();
  const store = await import('./locale-store');
  const { t } = await import('./index');
  expect(t('prep.title')).toBe(vietnamese['prep.title']);
  store.setLocale('en');
  expect(local.setItem).toHaveBeenLastCalledWith(store.LOCALE_STORAGE_KEY, 'en');
  expect(t('prep.title')).toBe(en['prep.title']);
  expect(t('prep.title', 'vi')).toBe(vietnamese['prep.title']);
  expect(document.documentElement.lang).toBe('en');
  store.setLocale('vi');
  expect(local.setItem).toHaveBeenLastCalledWith(store.LOCALE_STORAGE_KEY, 'vi');
  expect(t('prep.title')).toBe(vietnamese['prep.title']);
  expect(t('prep.title', 'en')).toBe(en['prep.title']);
  expect(document.documentElement.lang).toBe('vi');
});

it.each(['fr', 'EN', '', null, undefined, 1, {}])(
  'rejects invalid locale %j with RangeError',
  async (value) => {
    const local = storage();
    const store = await import('./locale-store');
    expect(() => store.setLocale(value)).toThrow(RangeError);
    expect(store.getLocale()).toBe('vi');
    expect(local.setItem).not.toHaveBeenCalled();
  },
);

it('has exactly the same translation keys in Vietnamese and English', () => {
  expect(Object.keys(en).sort()).toEqual(Object.keys(vietnamese).sort());
});
