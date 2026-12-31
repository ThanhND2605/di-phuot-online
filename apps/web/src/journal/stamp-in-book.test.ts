import { describe, expect, it } from 'vitest';
import { stampInBook } from './stamp-in-book';

const finishedAt = Date.parse('2026-12-31T10:00:00Z');

describe('stamps shown in a trip book', () => {
  it('shows a stamp written after the end while the trip has just finished', () => {
    expect(stampInBook(finishedAt + 60_000, finishedAt, false)).toBe(true);
  });
  it('keeps the stamp of the very last step when the book is reopened', () => {
    expect(stampInBook(finishedAt - 1, finishedAt, true)).toBe(true);
    expect(stampInBook(finishedAt + 1000, finishedAt, true)).toBe(true);
    expect(stampInBook(finishedAt + 5000, finishedAt, true)).toBe(true);
  });
  it('leaves out stamps from later trips when the book is reopened', () => {
    expect(stampInBook(finishedAt + 5001, finishedAt, true)).toBe(false);
    expect(stampInBook(finishedAt + 60_000, finishedAt, true)).toBe(false);
  });
});
