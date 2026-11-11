import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { POI_KINDS, PoiSchema, PoiFileSchema, parsePoiFile, type PoiFile } from '../index.ts';

function validFile(): PoiFile {
  return {
    schemaVersion: 1,
    routeId: 'test-route',
    generatedAt: '2026-11-11T00:00:00Z',
    attribution: ['© OpenStreetMap contributors'],
    pois: [
      {
        id: 'fuel-node-123',
        osmId: 'node/123',
        kind: 'fuel',
        name: '',
        lat: 23,
        lon: 105,
        distM: 100,
        offsetM: 0,
      },
      {
        id: 'food-way-456',
        osmId: 'way/456',
        kind: 'food',
        name: 'Quán',
        lat: 23,
        lon: 105,
        distM: 200,
        offsetM: 300,
      },
    ],
  };
}

describe('POI schema contract', () => {
  it('parses a valid file, including an unnamed POI and offset exactly 300 m', () => {
    expect(parsePoiFile(validFile())).toEqual(validFile());
  });

  it.each(POI_KINDS)('accepts kind %s', (kind) => {
    expect(PoiSchema.parse({ ...validFile().pois[0], kind }).kind).toBe(kind);
  });

  it('accepts manual sources, empty lists, and equal distances for distinct IDs', () => {
    const file = validFile();
    file.pois[1] = { ...file.pois[1]!, distM: 100, osmId: 'manual/quan-an' };
    expect(parsePoiFile(file)).toEqual(file);
    expect(parsePoiFile({ ...file, pois: [] }).pois).toEqual([]);
  });

  it.each([
    [
      'decreasing distance',
      (file: PoiFile) => {
        file.pois[1]!.distM = 99;
      },
      'pois.1.distM: POI distances must be non-decreasing',
    ],
    [
      'duplicate ID',
      (file: PoiFile) => {
        file.pois[1]!.id = file.pois[0]!.id;
      },
      'pois.1.id: POI IDs must be unique',
    ],
    [
      'offset above 300 m',
      (file: PoiFile) => {
        file.pois[1]!.offsetM = 300.001;
      },
      'pois.1.offsetM: POI offset must be at most 300 m',
    ],
  ] as const)('rejects %s with a typed error and issue path', (_label, change, message) => {
    const file = validFile();
    change(file);
    expect(() => parsePoiFile(file)).toThrow(Error);
    expect(() => parsePoiFile(file)).toThrow(`Invalid POI file:\n${message}`);
    expect(() => PoiFileSchema.parse(file)).toThrow(z.ZodError);
  });

  it.each([
    ['id', 'Fuel node 123', 'Must be a lowercase slug'],
    ['osmId', 'relation/123', 'Must be node/<id>, way/<id>, or manual/<slug>'],
    ['kind', 'scenic', 'Invalid option'],
    ['lat', 91, 'Too big'],
    ['lon', -181, 'Too small'],
    ['distM', -1, 'Too small'],
    ['offsetM', -1, 'Too small'],
    ['distM', Infinity, 'Invalid input'],
    ['offsetM', NaN, 'Invalid input'],
  ])('rejects invalid %s = %s', (field, value, message) => {
    const file = validFile();
    const input = { ...file, pois: [{ ...file.pois[0], [field]: value }] };
    expect(() => parsePoiFile(input)).toThrow(Error);
    expect(() => parsePoiFile(input)).toThrow(new RegExp(`pois\\.0\\.${field}: ${message}`));
  });

  it.each([
    ['schemaVersion', 2, 'Invalid input'],
    ['routeId', 'Test Route', 'Must be a lowercase slug'],
    ['generatedAt', 'yesterday', 'Invalid ISO datetime'],
    ['attribution', [], 'Too small'],
    ['pois', undefined, 'Invalid input'],
  ])('rejects invalid file field %s', (field, value, message) => {
    expect(() => parsePoiFile({ ...validFile(), [field]: value })).toThrow(Error);
    expect(() => parsePoiFile({ ...validFile(), [field]: value })).toThrow(`${field}: ${message}`);
  });

  it('rejects unknown file and POI fields with location', () => {
    expect(() => parsePoiFile({ ...validFile(), extra: true })).toThrow('(root): Unrecognized key');
    expect(() =>
      parsePoiFile({ ...validFile(), pois: [{ ...validFile().pois[0], extra: true }] }),
    ).toThrow('pois.0: Unrecognized key');
  });

  it('collects multiple invariant violations in one error', () => {
    const file = validFile();
    file.pois[1] = { ...file.pois[0]!, distM: 50, offsetM: 301 };
    expect(() => parsePoiFile(file)).toThrow(
      /pois\.1\.offsetM:[\s\S]*pois\.1\.distM:[\s\S]*pois\.1\.id:/,
    );
  });
});
