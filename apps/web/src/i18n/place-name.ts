import { stopNamesEn } from '@phuot/content';
import type { Poi, RouteStop } from '@phuot/shared';
import { t } from './index';
import { getLocale, type Locale } from './locale-store';

export function placeName(place: Poi | RouteStop, locale: Locale = getLocale()): string {
  const isPoi = 'osmId' in place;
  if (place.name) {
    if (locale === 'vi') return place.name;
    // OSM names remain original; the translated kind helps English-speaking riders.
    return isPoi
      ? `${t(`poi.${place.kind}`, locale)} · ${place.name}`
      : (stopNamesEn[place.id] ?? place.name);
  }
  return `${t(isPoi ? `poi.${place.kind}` : 'poi.stop', locale)} · ${t('world.km', locale)} ${(place.distM / 1000).toFixed(1)}`;
}
