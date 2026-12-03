import { haGiangNetwork, haGiangPois } from '@phuot/content';
import type { Poi, RouteStop } from '@phuot/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Locale } from './locale-store';
import { getLocale, LOCALE_STORAGE_KEY, setLocale } from './locale-store';
import { t } from './index';
import { placeName } from './place-name';

const stop = (id: string, name: string): RouteStop => ({
  id,
  name,
  kind: 'scenic',
  lat: 23,
  lon: 105,
  distM: 12345,
  offsetM: 0,
});

const poi = (kind: Poi['kind'], name: string, distM = 0): Poi => ({
  id: `test-${kind}`,
  osmId: 'manual/test-poi',
  kind,
  name,
  lat: 23,
  lon: 105,
  distM,
  offsetM: 0,
});

const originalLocale = getLocale();
const originalStorage = window.localStorage.getItem(LOCALE_STORAGE_KEY);

afterEach(() => {
  setLocale(originalLocale);
  if (originalStorage === null) window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  else window.localStorage.setItem(LOCALE_STORAGE_KEY, originalStorage);
  vi.restoreAllMocks();
});

describe('placeName', () => {
  it('preserves Vietnamese stop and named POI names, and formats unnamed POI distance', () => {
    expect(placeName(stop('meo-vac', 'Mèo Vạc'), 'vi')).toBe('Mèo Vạc');
    expect(placeName(poi('food', '2 Cô lùn quán'), 'vi')).toBe('2 Cô lùn quán');
    expect(placeName(poi('fuel', '', 12345), 'vi')).toBe('Cây xăng · km 12.3');
  });

  it('uses unaccented translated stop names and English POI kind labels', () => {
    expect(placeName(stop('meo-vac', 'Mèo Vạc'), 'en')).toBe('Meo Vac');
    expect(placeName(stop('ma-pi-leng', 'Mã Pì Lèng'), 'en')).toBe('Ma Pi Leng Pass');
    expect(placeName(poi('food', '2 Cô lùn quán'), 'en')).toBe('Restaurant · 2 Cô lùn quán');
    expect(placeName(poi('lodging', 'Nhà Lan'), 'en')).toBe('Homestay · Nhà Lan');
    expect(placeName(poi('repair', '', 12345), 'en')).toBe('Repair shop · km 12.3');
    expect(placeName(stop('xa-la', 'Xã Lạ'), 'en')).toBe('Xã Lạ');
  });

  it.each([
    ['en', 'Meo Vac'],
    ['vi', 'Mèo Vạc'],
  ] as const)(
    'uses the stored %s locale when no locale argument is passed',
    (locale: Locale, expected: string) => {
      setLocale(locale);
      expect(placeName(stop('meo-vac', 'Mèo Vạc'))).toBe(expected);
    },
  );

  it('localizes every named network POI without translating its OSM name', () => {
    for (const item of haGiangPois.pois.filter((entry) => entry.name.length > 0)) {
      expect(placeName(item, 'en')).toBe(`${t(`poi.${item.kind}`, 'en')} · ${item.name}`);
      expect(placeName(item, 'vi')).toBe(item.name);
    }
  });

  it('returns unaccented English names for every network stop', () => {
    const stops = haGiangNetwork.segments.flatMap((segment) => segment.stops);
    for (const item of stops) {
      expect(placeName(item, 'en'), `stop ${item.id}`).toMatch(/^[A-Za-z ]+$/);
    }
  });
});
