import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { PoiFileSchema, type Poi, type PoiFile } from '../index.ts';

function poi(id: string, distM: number, segmentId?: string): Poi {
  return {
    id,
    osmId: 'node/1',
    kind: 'fuel',
    name: '',
    lat: 23,
    lon: 105,
    distM,
    offsetM: 0,
    ...(segmentId === undefined ? {} : { segmentId }),
  };
}

function file(pois: Poi[]): PoiFile {
  return {
    schemaVersion: 1,
    routeId: 'main',
    generatedAt: '2026-11-27T00:00:00Z',
    attribution: ['Synthetic POI acceptance data'],
    pois,
  };
}

describe('POI segment schema acceptance', () => {
  it('accepts legacy files without segmentId', () => {
    const input = file([poi('a', 100), poi('b', 200)]);
    expect(PoiFileSchema.parse(input)).toEqual(input);
  });

  it('accepts and preserves a valid segmentId slug', () => {
    const input = file([poi('a', 100, 'vong-du-gia')]);
    expect(PoiFileSchema.parse(input)).toEqual(input);
  });

  it('rejects decreasing distM within the same segment', () => {
    expect(() =>
      PoiFileSchema.parse(file([poi('a', 200, 'branch'), poi('b', 100, 'branch')])),
    ).toThrow(z.ZodError);
  });

  it('accepts segment B at 100 m after segment A at 900 m', () => {
    const input = file([poi('a', 900), poi('b', 100, 'branch')]);
    expect(PoiFileSchema.parse(input)).toEqual(input);
  });

  it('rejects an invalid segmentId slug', () => {
    expect(() => PoiFileSchema.parse(file([poi('a', 100, 'Du Gia!')]))).toThrow(z.ZodError);
  });

  it('rejects duplicate IDs across distinct segments', () => {
    expect(() => PoiFileSchema.parse(file([poi('same', 100), poi('same', 200, 'branch')]))).toThrow(
      z.ZodError,
    );
  });

  it('checks each segment even when another segment separates its entries', () => {
    expect(() =>
      PoiFileSchema.parse(file([poi('a', 200, 'branch'), poi('b', 50), poi('c', 100, 'branch')])),
    ).toThrow(z.ZodError);
  });

  it('groups missing segmentId and explicit routeId as the same main segment', () => {
    expect(() => PoiFileSchema.parse(file([poi('a', 200), poi('b', 100, 'main')]))).toThrow(
      z.ZodError,
    );
  });
});
