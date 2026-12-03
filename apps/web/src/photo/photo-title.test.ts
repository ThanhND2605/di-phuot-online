import type { PhotoLabel } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import { photoTitle } from './photo-title';

const label: PhotoLabel = {
  stopId: 'ma-pi-leng',
  stopName: 'Đèo Mã Pí Lèng',
  km: 123.4,
  day: 1,
  hour: 12,
  minute: 0,
  weekday: 0,
};

describe('photoTitle', () => {
  it('translates the stable stop ID in English and preserves the Vietnamese route name', () => {
    expect(photoTitle(label, 'en')).toBe('Ma Pi Leng Pass · km 123.4');
    expect(photoTitle(label, 'vi')).toBe('Đèo Mã Pí Lèng · km 123.4');
  });

  it.each(['en', 'vi'] as const)('preserves names without a translation or ID in %s', (locale) => {
    expect(photoTitle({ ...label, stopId: 'unknown-stop' }, locale)).toBe(
      'Đèo Mã Pí Lèng · km 123.4',
    );
    expect(photoTitle({ ...label, stopId: null }, locale)).toBe('Đèo Mã Pí Lèng · km 123.4');
  });

  it('uses the localized route label when there is no nearby stop', () => {
    const onRoute: PhotoLabel = { ...label, stopId: null, stopName: null };
    expect(photoTitle(onRoute, 'en')).toBe('QL4C mountain road · km 123.4');
    expect(photoTitle(onRoute, 'vi')).toBe('Cung đường QL4C · km 123.4');
  });
});
