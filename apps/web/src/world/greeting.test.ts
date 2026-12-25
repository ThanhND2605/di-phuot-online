import { GREETING_LINES } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import { t } from '../i18n';
import { en } from '../i18n/en';
import { vi } from '../i18n/vi';
import { bubbleAnchor, bubbleScale, wrapGreeting } from './GreetingBubble';
import { greetingKey } from './greeting-key';

const pools = ['adult', 'child'] as const;

describe('greetings', () => {
  it.each(Object.entries({ vi, en }))('%s has exactly the lines the rule can pick', (_, texts) => {
    const written = Object.keys(texts).filter((key) => key.startsWith('life.greeting.'));
    const expected = pools.flatMap((pool) =>
      Array.from({ length: GREETING_LINES[pool] }, (_line, i) => greetingKey(pool, i)),
    );
    expect(written.sort()).toEqual([...expected].sort());
    expect(new Set(expected.map((key) => Reflect.get(texts, key))).size).toBe(expected.length);
  });

  it('rejects a line nobody wrote', () => {
    expect(() => greetingKey('child', GREETING_LINES.child)).toThrow(RangeError);
  });

  it('fits every line in two rows of the bubble', () => {
    // About the average glyph of the bubble font at its starting size.
    const measure = (row: string) => row.length * 25;
    for (const locale of ['vi', 'en'] as const)
      for (const pool of pools)
        for (let line = 0; line < GREETING_LINES[pool]; line++) {
          const text = t(greetingKey(pool, line), locale);
          const rows = wrapGreeting(text, 456, measure);
          expect(rows.join(' ')).toBe(text);
          expect(rows.length, text).toBeLessThanOrEqual(2);
        }
  });

  it('grows with distance within limits', () => {
    expect(bubbleScale(1)).toBe(1.6);
    expect(bubbleScale(20)).toBeCloseTo(6);
    expect(bubbleScale(500)).toBe(18);
  });

  it('keeps the bubble of a speaker near the edge on screen', () => {
    expect(bubbleAnchor(0, 0.6)).toBe(0.5);
    for (const speakerX of [-0.9, -0.5, 0.4, 0.9]) {
      const anchor = bubbleAnchor(speakerX, 0.9);
      expect(speakerX - anchor * 0.9).toBeGreaterThanOrEqual(-1);
      expect(speakerX + (1 - anchor) * 0.9).toBeLessThanOrEqual(1);
    }
  });
});
