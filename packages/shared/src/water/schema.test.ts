import { describe, expect, it } from 'vitest';

import {
  WaterFileSchema,
  parseWaterFile,
  type WaterFile,
  type River,
  type WaterPoint,
} from './schema.ts';

function validFile(): WaterFile {
  const points: WaterPoint[] = [
    { x: 0, y: 0, levelM: 400 },
    { x: 100, y: 0, levelM: 399 },
  ];
  const rivers: River[] = [
    { id: 'way/12#0', name: '', widthM: 5, points },
    { id: 'way/12#1', name: 'Nho Quế', widthM: 300, points: points.map((p) => ({ ...p, y: 200 })) },
  ];
  return {
    schemaVersion: 1,
    routeId: 'ha-giang',
    generatedAt: '2026-11-12T00:00:00Z',
    attribution: ['© OpenStreetMap contributors'],
    rivers,
  };
}

function reject(input: unknown, path: string): void {
  expect(() => parseWaterFile(input)).toThrow(Error);
  expect(() => parseWaterFile(input)).toThrow(path);
  expect(WaterFileSchema.safeParse(input).success).toBe(false);
}

describe('water schema acceptance', () => {
  it('accepts a minimal file with no rivers', () => {
    const file = { ...validFile(), rivers: [] };
    expect(parseWaterFile(file)).toEqual(file);
    expect(WaterFileSchema.parse(file)).toEqual(file);
  });

  it('accepts two distinct runs, empty names, and inclusive width boundaries', () => {
    expect(parseWaterFile(validFile())).toEqual(validFile());
    expect(WaterFileSchema.parse(validFile())).toEqual(validFile());
  });

  it.each([
    ['schemaVersion', 2],
    ['routeId', 'Ha Giang'],
    ['generatedAt', 'yesterday'],
    ['attribution', []],
    ['attribution', ['']],
  ])('rejects invalid file field %s = %j', (field, value) => {
    reject({ ...validFile(), [field]: value }, field);
  });

  it.each([4.9, 300.1, NaN, Infinity])('rejects widthM=%s with its full path', (widthM) => {
    const file = validFile();
    reject({ ...file, rivers: [{ ...file.rivers[0], widthM }] }, 'rivers.0.widthM');
  });

  it('rejects a one-point river', () => {
    const file = validFile();
    reject(
      { ...file, rivers: [{ ...file.rivers[0], points: [{ x: 0, y: 0, levelM: 100 }] }] },
      'rivers.0.points',
    );
  });

  it.each([
    ['x', NaN],
    ['y', Infinity],
    ['levelM', Infinity],
  ] as const)('rejects non-finite %s', (field, value) => {
    const file = validFile();
    const river = file.rivers[0]!;
    reject(
      {
        ...file,
        rivers: [{ ...river, points: [{ ...river.points[0], [field]: value }, river.points[1]] }],
      },
      `rivers.0.points.0.${field}`,
    );
  });

  it('rejects malformed OSM run IDs', () => {
    const file = validFile();
    reject({ ...file, rivers: [{ ...file.rivers[0], id: 'river-1' }] }, 'rivers.0.id');
  });

  it('locates a duplicate ID at the second river', () => {
    const file = validFile();
    file.rivers[1]!.id = file.rivers[0]!.id;
    reject(file, 'rivers.1.id');
    const result = WaterFileSchema.safeParse(file);
    expect(result.success).toBe(false);
    if (result.success) throw new Error('Duplicate river ID unexpectedly accepted');
    expect(result.error.issues.map((issue) => issue.path)).toContainEqual(['rivers', 1, 'id']);
  });

  it.each(['file', 'river', 'point'] as const)('rejects unknown keys at %s level', (level) => {
    const file = validFile();
    const river = file.rivers[0]!;
    if (level === 'file') reject({ ...file, extra: true }, 'extra');
    if (level === 'river') reject({ ...file, rivers: [{ ...river, extra: true }] }, 'rivers.0');
    if (level === 'point')
      reject(
        {
          ...file,
          rivers: [{ ...river, points: [{ ...river.points[0], extra: true }, river.points[1]] }],
        },
        'rivers.0.points.0',
      );
  });
});
