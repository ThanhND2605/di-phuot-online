import { describe, expect, it } from 'vitest';
import { questPeople } from '@phuot/content';
import { metPeople, openingThanks, splitGiver } from './met-people';

describe('people remembered in the journal', () => {
  const ids = questPeople.slice(0, 5).map((person) => person.questId);
  it.each([0, 1, 3, 5])('remembers the latest three of %i people', (count) => {
    const input = ids.slice(0, count);
    const before = [...input];
    const result = metPeople(input, 'vi');
    expect(result.people.map((person) => person.questId)).toEqual([...input].reverse().slice(0, 3));
    expect(result.remaining).toBe(Math.max(0, count - 3));
    expect(input).toEqual(before);
  });
  it('ignores unknown IDs and repeated completions without losing valid people', () => {
    expect(metPeople(['unknown', ids[0]!, ids[0]!, 'future-quest'], 'vi').people).toHaveLength(1);
    expect(metPeople(['unknown'], 'en')).toEqual({ people: [], remaining: 0 });
  });
  it('splits only the first comma and keeps givers without a profession', () => {
    expect(splitGiver('Anh Tuấn, bưu tá, cao nguyên')).toEqual({
      name: 'Anh Tuấn',
      job: 'bưu tá, cao nguyên',
    });
    expect(splitGiver('Bà Mai')).toEqual({ name: 'Bà Mai', job: '' });
  });
  it('quotes complete opening sentences, including ellipses and question marks', () => {
    expect(openingThanks('Thư đến rồi! Cảm ơn bạn nhé. Còn một câu sau.')).toBe(
      'Thư đến rồi! Cảm ơn bạn nhé.',
    );
    expect(openingThanks('Để bà xem nào... Đẹp quá. Câu thứ ba.')).toBe(
      'Để bà xem nào... Đẹp quá.',
    );
    expect(openingThanks('That worked? Thank you! Another sentence.')).toBe(
      'That worked? Thank you!',
    );
    const long =
      'Một lời cảm ơn dài nhưng vẫn là một câu trọn vẹn, và không bị cắt ngang dù dài hơn khoảng dành cho hai câu.';
    expect(openingThanks(`${long} Cảm ơn nhé.`)).toBe(long);
  });
  it('uses translated names and the quest appearance without guessing a profession', () => {
    const vi = metPeople(ids.slice(0, 1), 'vi').people[0]!;
    const en = metPeople(ids.slice(0, 1), 'en').people[0]!;
    expect(vi).toMatchObject({ name: 'Anh Tuấn', job: 'bưu tá', appearance: questPeople[0] });
    expect(en.name).toBe('Tuan');
    expect(en.thanks).not.toBe(vi.thanks);
    expect(metPeople([ids[2]!], 'vi').people[0]!.job).toBe('');
  });
});
