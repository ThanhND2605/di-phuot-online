import { stopNamesEn } from '@phuot/content';
import type { PhotoLabel } from '@phuot/shared';
import { t, type Locale } from '../i18n';

export function photoTitle(label: PhotoLabel, locale: Locale): string {
  // Labels retain route names; translate by stable ID only when rendering a new capture.
  const name =
    (locale === 'en' && label.stopId ? stopNamesEn[label.stopId] : undefined) ??
    label.stopName ??
    t('photo.route', locale);
  return `${name} · ${t('world.km', locale)} ${label.km}`;
}
