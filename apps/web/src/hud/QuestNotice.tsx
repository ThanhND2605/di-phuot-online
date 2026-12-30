import { t, type MessageKey } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { useGameStore } from '../state/game-store';
import { money } from './StopMenu';

export function QuestNotice({
  inMenu = false,
  focusMenu,
}: {
  inMenu?: boolean;
  focusMenu?: () => void;
}) {
  useLocale();
  const snapshot = useGameStore();
  if (
    !snapshot?.questNotice ||
    snapshot.session.cutscene ||
    snapshot.event ||
    snapshot.session.finished ||
    snapshot.preparing ||
    Boolean(snapshot.menu) !== inMenu
  )
    return null;
  const { questNotice: notice, session } = snapshot;
  return (
    <div
      className={`hud-panel quest-notice${inMenu ? '' : ' quest-notice-floating'}`}
      data-testid="quest-notice"
      role="status"
    >
      {notice.completed.map(({ questId, stepId }, index) => {
        const quest = session.content.quests.find((entry) => entry.id === questId);
        const stepIndex = quest?.steps.findIndex((step) => step.id === stepId) ?? -1;
        if (!quest || stepIndex < 0) return null;
        const next = quest.steps[stepIndex + 1];
        return (
          <div key={`${questId}-${stepId}-${index}`}>
            <p>{t(`quest.${questId}.${next ? `done.${stepId}` : 'thanks'}` as MessageKey)}</p>
            {next && (
              <p>
                {t('questUi.next')}: {t(`quest.${questId}.step.${next.id}` as MessageKey)}
              </p>
            )}
          </div>
        );
      })}
      {notice.rewards.map((reward, index) => (
        <div key={`${reward.questId}-${index}`}>
          <p>
            {t('questUi.received')}: {money(reward.moneyVnd)}
          </p>
          {reward.moneyVnd <
            (session.content.quests.find((quest) => quest.id === reward.questId)?.rewardVnd ??
              0) && <p>{t('questUi.damaged')}</p>}
          {reward.keepsakeIds.map((id) => (
            <p key={id}>
              {t('questUi.keepsake').replace('{name}', t(`keepsake.${id}` as MessageKey))}
            </p>
          ))}
        </div>
      ))}
      {!notice.keepsakesSaved && notice.rewards.some((reward) => reward.keepsakeIds.length > 0) && (
        <p>{t('questUi.saveFailed')}</p>
      )}
      <button
        className="poi-button"
        onClick={(event) => {
          if (!inMenu) {
            const fallback = Array.from(
              document.querySelectorAll<HTMLButtonElement>('.hud button:not(:disabled)'),
            ).find(
              (button) =>
                !event.currentTarget.closest('[data-testid="quest-notice"]')?.contains(button) &&
                button.checkVisibility({ visibilityProperty: true }),
            );
            fallback?.focus();
          }
          session.dismissQuestNotice();
          focusMenu?.();
        }}
      >
        {t('questUi.close')}
      </button>
    </div>
  );
}
