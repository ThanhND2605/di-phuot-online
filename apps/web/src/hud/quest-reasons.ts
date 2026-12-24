import type { QuestAcceptReason } from '@phuot/shared';
import type { MessageKey } from '../i18n';

// Dùng chung cho nút nhận thường và nhận sau khi chằng hàng: một câu lý do cho mỗi từ chối.
export const questAcceptReasons: Record<QuestAcceptReason | 'unavailable', MessageKey> = {
  alreadyActive: 'questUi.alreadyActive',
  alreadyDone: 'questUi.alreadyDone',
  wrongPlace: 'questUi.wrongPlace',
  wrongSeason: 'questUi.wrongSeason',
  tooMany: 'questUi.tooMany',
  overVolume: 'questUi.overVolume',
  overWeight: 'questUi.overWeight',
  overRackSlots: 'questUi.overRackSlots',
  overRackWeight: 'questUi.overRackWeight',
  unavailable: 'questUi.unavailable',
};
