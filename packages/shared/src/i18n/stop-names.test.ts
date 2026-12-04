import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { parseStopNamesEn } from '../index.ts';

describe('parseStopNamesEn', () => {
  it('preserves printable ASCII names and their IDs', () => {
    const names = { 'city-center': 'City Center', 'gate-2': 'Gate 2 (North)' };
    expect(parseStopNamesEn(names)).toEqual(names);
  });

  it.each<unknown>([
    null,
    [],
    '',
    { '': 'City' },
    { stop: 123 },
    { stop: '' },
    { stop: '   ' },
    { stop: ' City' },
    { stop: 'City ' },
    { stop: 'Mèo Vạc' },
    { stop: 'City\tCenter' },
    { stop: 'City\nCenter' },
    { stop: 'City\x7F' },
  ])('rejects invalid names or records: %j', (input) => {
    expect(() => parseStopNamesEn(input)).toThrow(ZodError);
  });
});
