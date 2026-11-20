import { describe, expect, it } from 'vitest';
import { quickReactions } from './chat.ts';
import { quickReactions as publicQuickReactions } from './index.ts';

describe('quick reaction content', () => {
  it('exports the contracted reactions in order', () => {
    expect(quickReactions).toEqual(['👍', '⛽', '📸', '🛑', '😴']);
    expect(new Set(quickReactions).size).toBe(quickReactions.length);
    expect(
      quickReactions.every((reaction) => {
        const points = Array.from(reaction);
        return points.length >= 1 && points.length <= 2 && reaction.trim().length > 0;
      }),
    ).toBe(true);
  });

  it('is exported from the package index', () => {
    expect(publicQuickReactions).toBe(quickReactions);
  });
});
