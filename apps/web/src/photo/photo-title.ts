import { stopNamesEn } from '@phuot/content';
import type { PhotoLabel } from '@phuot/shared';
import { t, type Locale, type MessageKey } from '../i18n';

export function photoTitle(label: PhotoLabel, locale: Locale): string {
  // Labels retain route names; translate by stable ID only when rendering a new capture.
  const name =
    (locale === 'en' && label.stopId ? stopNamesEn[label.stopId] : undefined) ??
    label.stopName ??
    t('photo.route', locale);
  return `${name} · ${t('world.km', locale)} ${label.km}`;
}

const days: MessageKey[] = [
  'hud.sun',
  'hud.mon',
  'hud.tue',
  'hud.wed',
  'hud.thu',
  'hud.fri',
  'hud.sat',
];

export function photoSubtitle(label: PhotoLabel): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${t('photo.day')} ${label.day} · ${pad(label.hour)}:${pad(label.minute)} · ${t(days[label.weekday]!)}`;
}
