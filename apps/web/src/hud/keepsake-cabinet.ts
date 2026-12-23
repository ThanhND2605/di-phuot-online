import { keepsakes, quests } from '@phuot/content';
import { KEEPSAKE_KINDS } from '@phuot/shared';

export function cabinetGroups(owned: readonly string[], worn: readonly string[]) {
  return KEEPSAKE_KINDS.map((kind) => ({
    kind,
    items: keepsakes
      .filter((item) => item.kind === kind)
      .map((item) => ({
        ...item,
        owned: owned.includes(item.id),
        worn: owned.includes(item.id) && worn.includes(item.id) && kind !== 'photo-frame',
        questId: quests.find((quest) => quest.keepsakeIds.includes(item.id))?.id,
      })),
  }));
}
