import { expect, it } from 'vitest';
import { quests, keepsakes } from '@phuot/content';
import { vi } from './vi';
import { en } from './en';

for (const [locale, messages] of Object.entries({ vi, en })) {
  it(`${locale}: exact quest, cargo and keepsake keys and clean text`, () => {
    const expected = new Set<string>();
    for (const quest of quests) {
      for (const suffix of ['title', 'giver', 'offer', 'thanks'])
        expected.add(`quest.${quest.id}.${suffix}`);
      for (const [index, step] of quest.steps.entries()) {
        expected.add(`quest.${quest.id}.step.${step.id}`);
        if (index < quest.steps.length - 1) expected.add(`quest.${quest.id}.done.${step.id}`);
        if (step.type === 'deliver')
          for (const cargo of step.cargo) expected.add(`cargo.${cargo.id}`);
      }
    }
    for (const keepsake of keepsakes) expected.add(`keepsake.${keepsake.id}`);
    const entries = Object.entries(messages).filter(([key]) =>
      /^(quest|cargo|keepsake)\./.test(key),
    );
    expect(entries.map(([key]) => key).sort()).toEqual([...expected].sort());
    for (const [key, value] of entries) {
      expect(value.trim()).toBe(value);
      expect(value.length).toBeGreaterThan(0);
      if (key.endsWith('.offer')) {
        // Không tách dấu chấm trong danh xưng tiếng Anh như Mrs. thành câu riêng.
        const sentences = value
          .replace(/\b(?:Mr|Mrs|Ms|Dr)\./g, '')
          .split(/[.!?]+(?:\s|$)/)
          .filter((part) => part.trim().length > 0);
        expect(sentences.length).toBeGreaterThanOrEqual(2);
        expect(sentences.length).toBeLessThanOrEqual(4);
      }
    }
  });
}
