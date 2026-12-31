import { describe, expect, it } from 'vitest';
import { stampInBook } from './stamp-in-book';

const finishedAt = Date.parse('2026-12-31T10:00:00Z');

describe('stamps shown in a trip book', () => {
  it('shows stamps written up to the moment the trip was saved', () => {
    expect(stampInBook(finishedAt - 60_000, finishedAt)).toBe(true);
    expect(stampInBook(finishedAt, finishedAt)).toBe(true);
  });
  it('leaves out a stamp another trip or tab earned right after the end', () => {
    expect(stampInBook(finishedAt + 1, finishedAt)).toBe(false);
    expect(stampInBook(finishedAt + 1000, finishedAt)).toBe(false);
  });
});
