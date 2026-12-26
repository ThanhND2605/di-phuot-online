import { describe, expect, it } from 'vitest';
import { parseQuestPeople } from './people.ts';
import type { Quest } from './types.ts';

const quest = (id: string): Quest => ({
  id,
  giver: { kind: 'stop', segmentId: 'road', id: 'stop' },
  steps: [{ id: 'go', type: 'visit', at: { kind: 'stop', segmentId: 'road', id: 'other' } }],
  rewardVnd: 50_000,
  keepsakeIds: [],
});
const person = (questId: string) => ({
  questId,
  female: true,
  coat: '#3e5590',
  trousers: '#4a4f6b',
  holds: 'letter',
});

describe('people who ask for favours', () => {
  it('keeps the looks as written', () => {
    const looks = [{ ...person('a'), older: true }, person('b')];
    expect(parseQuestPeople(looks, [quest('a'), quest('b')])).toEqual(looks);
  });

  it('needs exactly one person for every quest', () => {
    const quests = [quest('a'), quest('b')];
    expect(() => parseQuestPeople([person('a')], quests)).toThrow('Quest without a person: b');
    expect(() => parseQuestPeople([person('a'), person('a')], quests)).toThrow('Two people');
    expect(() => parseQuestPeople([person('a'), person('c')], quests)).toThrow('without a quest');
  });

  it('refuses unknown clothes, props and colours', () => {
    const wrong = [{ holds: 'sword' }, { coat: 'blue' }, { hat: 'crown' }];
    for (const patch of wrong)
      expect(() => parseQuestPeople([{ ...person('a'), ...patch }], [quest('a')])).toThrow();
  });
});
