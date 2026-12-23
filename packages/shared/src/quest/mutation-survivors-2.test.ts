import { describe, expect, it } from 'vitest';
import { QuestLogSchema, parseKeepsakeCollection, wearKeepsake, type Keepsake } from '../index.ts';

describe('slug must consume the entire ID', () => {
  it.each(['abc!', 'abc-'])('rejects trailing character in %s at every log ID position', (id) => {
    for (const log of [
      { active: [], doneIds: [id] },
      { active: [{ questId: id, stepIndex: 0, damaged: false }], doneIds: [] },
    ]) {
      const result = QuestLogSchema.safeParse(log);
      expect(result.success).toBe(false);
      if (result.success) continue;
      expect(result.error.name).toBe('ZodError');
      expect(result.error.message).toContain('Must be a lowercase slug');
    }
    expect(() => parseKeepsakeCollection({ version: 1, ids: [id] })).toThrowError(
      /Must be a lowercase slug/,
    );
  });
  it('accepts complete lowercase slugs', () => {
    expect(QuestLogSchema.parse({ active: [], doneIds: ['abc', 'abc-2'] })).toEqual({
      active: [],
      doneIds: ['abc', 'abc-2'],
    });
    expect(parseKeepsakeCollection({ version: 1, ids: ['abc', 'abc-2'] })).toEqual({
      version: 1,
      ids: ['abc', 'abc-2'],
    });
  });
});
const catalog: Keepsake[] = [
  ...['one', 'two', 'three', 'four'].map((id) => ({ id, kind: 'bike-sticker' as const })),
  { id: 'hat', kind: 'head' },
];
it.each([1, 2, 3])('wearing with %s existing stickers evicts only at capacity', (count) => {
  const stickers = ['two', 'one', 'three'].slice(0, count);
  const worn = Object.freeze(['hat', ...stickers]);
  expect(wearKeepsake(worn, 'four', catalog)).toEqual([
    'hat',
    ...stickers.slice(count === 3 ? 1 : 0),
    'four',
  ]);
  expect(worn).toEqual(['hat', ...stickers]);
});
