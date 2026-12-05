import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { parseEventDefs } from './schema.ts';

const legacyEvent = {
  id: 'season-schema-fixture',
  trigger: { kind: 'random' },
  weight: 1,
  maxPerTrip: 1,
  choices: [
    { id: 'join', effects: [] },
    { id: 'pass', effects: [] },
  ],
};

describe('T21-S3 event seasons schema acceptance', () => {
  it.each([{ seasons: ['hoa-dao'] }, { seasons: ['tam-giac-mach', 'hoa-cai'] }])(
    'accepts and preserves valid seasons $seasons',
    ({ seasons }) => {
      const input = { ...legacyEvent, seasons };
      expect(parseEventDefs([input])).toEqual([input]);
    },
  );

  it.each([
    { label: 'empty list', seasons: [] },
    { label: 'unknown ID', seasons: ['winter'] },
    { label: 'duplicate ID', seasons: ['hoa-dao', 'hoa-dao'] },
  ])('rejects $label with ZodError', ({ seasons }) => {
    expect(() => parseEventDefs([{ ...legacyEvent, seasons }])).toThrow(ZodError);
  });

  it('preserves legacy events without seasons', () => {
    expect(parseEventDefs([legacyEvent])).toEqual([legacyEvent]);
  });
});
