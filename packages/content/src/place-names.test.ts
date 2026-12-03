import { describe, expect, it } from 'vitest';
import { haGiangRoute } from './index';
import { haGiangNetwork } from './network';
import { parseStopNamesEn, stopNamesEn } from './place-names';

const expected = {
  'tp-ha-giang': 'Ha Giang City',
  'doc-bac-sum': 'Bac Sum Slope',
  'cong-troi-quan-ba': 'Quan Ba Heaven Gate',
  'yen-minh': 'Yen Minh',
  'doc-tham-ma': 'Tham Ma Slope',
  'dinh-thu-ho-vuong': 'Vuong Family Palace',
  'pho-co-dong-van': 'Dong Van Old Quarter',
  'ma-pi-leng': 'Ma Pi Leng Pass',
  'meo-vac': 'Meo Vac',
  'cot-co-lung-cu': 'Lung Cu Flag Tower',
  'du-gia': 'Du Gia',
};

describe('English stop names', () => {
  it('matches the approved translations exactly', () => {
    expect(stopNamesEn).toEqual(expected);
  });

  it('covers every network stop and every route stop exactly once', () => {
    const networkIds = haGiangNetwork.segments.flatMap((segment) =>
      segment.stops.map((stop) => stop.id),
    );
    const routeIds = haGiangRoute.stops.map((stop) => stop.id);
    expect(new Set(Object.keys(stopNamesEn))).toEqual(new Set(networkIds));
    expect(routeIds.every((id) => Object.hasOwn(stopNamesEn, id))).toBe(true);
    expect(Object.keys(stopNamesEn)).toHaveLength(networkIds.length);
  });

  it('contains trimmed printable ASCII values', () => {
    for (const value of Object.values(stopNamesEn)) {
      expect(value).toMatch(/^[\x20-\x7E]+$/);
      expect(value).toBe(value.trim());
    }
  });

  it.each<[unknown, string]>([
    ['', 'empty string'],
    [{ 'meo-vac': '' }, 'empty value'],
    [{ 'meo-vac': 'Mèo Vạc' }, 'accented value'],
    [{ 'meo-vac': 123 }, 'non-string value'],
    [null, 'non-object input'],
  ])('rejects %s (%s) with ZodError', (input) => {
    expect(() => parseStopNamesEn(input)).toThrow(expect.objectContaining({ name: 'ZodError' }));
  });

  it('parses a valid ASCII name object', () => {
    expect(parseStopNamesEn({ 'meo-vac': 'Meo Vac' })).toEqual({ 'meo-vac': 'Meo Vac' });
  });
});
