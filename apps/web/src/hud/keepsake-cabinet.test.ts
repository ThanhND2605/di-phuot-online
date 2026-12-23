import { expect, it } from 'vitest';
import { keepsakes, quests } from '@phuot/content';
import { cabinetGroups } from './keepsake-cabinet';

it('groups all nine keepsakes in six positions with their awarding quest', () => {
  const groups = cabinetGroups([], []);
  expect(groups).toHaveLength(6);
  const items = groups.flatMap((group) => group.items);
  expect(items).toHaveLength(9);
  expect(items.map((item) => item.id).sort()).toEqual(keepsakes.map((item) => item.id).sort());
  for (const item of items) {
    expect(item.owned).toBe(false);
    expect(item.worn).toBe(false);
    expect(quests.find((quest) => quest.id === item.questId)?.keepsakeIds).toContain(item.id);
  }
});
it('never marks unowned items or photo frames as worn', () => {
  const items = cabinetGroups(
    ['hoa-cai-mu', 'khung-anh-cu'],
    ['hoa-cai-mu', 'non-la', 'khung-anh-cu'],
  ).flatMap((group) => group.items);
  expect(items.filter((item) => item.worn).map((item) => item.id)).toEqual(['hoa-cai-mu']);
  expect(items.filter((item) => item.owned)).toHaveLength(2);
});
