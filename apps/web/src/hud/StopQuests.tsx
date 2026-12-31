import { useEffect, useState } from 'react';
import { PACKING_BONUS_VND } from '@phuot/shared';
import { t, type MessageKey } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { useGameStore } from '../state/game-store';
import { money } from './StopMenu';
import { questAcceptReasons } from './quest-reasons';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Icon } from '../ui/icons';

export function StopQuests({
  focusMenu,
  onPack,
}: {
  focusMenu: () => void;
  onPack: (questId: string) => void;
}) {
  useLocale();
  const snapshot = useGameStore();
  const [expanded, setExpanded] = useState<string>();
  const [message, setMessage] = useState<MessageKey>();
  useEffect(() => {
    if (message !== 'questUi.accepted') return;
    const timer = window.setTimeout(() => setMessage(undefined), 3500);
    return () => window.clearTimeout(timer);
  }, [message]);
  if (!snapshot?.menu) return null;
  const { session } = snapshot;
  const talks = session.questTalks;
  const targetIds = session.questTargetIds;
  return (
    <div className="stop-quests stop-quest-list">
      {talks.length > 0 && (
        <Button
          variant="primary"
          shape="compact"
          className="quest-talk stop-action"
          onClick={() => {
            session.talkQuest();
            focusMenu();
          }}
        >
          <Icon name="chat" size={28} />
          <span className="stop-action-copy">
            {t('questUi.talk')} ·{' '}
            {talks.map(({ questId }) => t(`quest.${questId}.title` as MessageKey)).join(', ')}
          </span>
        </Button>
      )}
      {targetIds
        .filter((id) => !talks.some((talk) => talk.questId === id))
        .map((id) => {
          const progress = snapshot.questLog.active.find((entry) => entry.questId === id);
          const step =
            progress &&
            session.content.quests.find((quest) => quest.id === id)?.steps[progress.stepIndex];
          return step && <p key={id}>{t(`quest.${id}.step.${step.id}` as MessageKey)}</p>;
        })}
      {session.questOffers.map((quest) => (
        <div key={quest.id}>
          <Button
            variant="outline"
            className="stop-action stop-quest-toggle"
            aria-expanded={expanded === quest.id}
            onClick={() => {
              setExpanded(expanded === quest.id ? undefined : quest.id);
              setMessage(undefined);
            }}
          >
            <Icon name="quest-new" size={28} />
            <span className="stop-action-copy">
              {t(`quest.${quest.id}.title` as MessageKey)}
              <span className="sr-only"> · </span>
              <small>{t(`quest.${quest.id}.giver` as MessageKey)}</small>
            </span>
            <Icon name={expanded === quest.id ? 'arrow-down' : 'chevron-right'} size={20} />
          </Button>
          {expanded === quest.id && (
            <Card tone="cream" className="quest-offer stop-quest-offer">
              <p>{t(`quest.${quest.id}.offer` as MessageKey)}</p>
              <div className="stop-quest-details">
                <p className="stop-quest-detail">
                  <Icon name="star" />
                  <span>
                    {t('questUi.reward')}: {money(quest.rewardVnd)}
                  </span>
                </p>
                {quest.keepsakeIds.map((id) => (
                  <p key={id} className="stop-quest-detail">
                    <Icon name="stamp" />
                    <span>
                      {t('questUi.keepsake').replace('{name}', t(`keepsake.${id}` as MessageKey))}
                    </span>
                  </p>
                ))}
                <ul className="stop-quest-cargo">
                  {quest.steps
                    .flatMap((step) => (step.type === 'deliver' ? step.cargo : []))
                    .map((cargo) => (
                      <li key={cargo.id} className="stop-quest-detail">
                        <Icon name={cargo.size === 'small' ? 'backpack' : 'box'} />
                        <span>
                          {t(`cargo.${cargo.id}` as MessageKey)} ·{' '}
                          {cargo.size === 'small'
                            ? `${cargo.volumeL} ${t('questUi.liters')}`
                            : `${cargo.slots} ${t('questUi.slots')}`}{' '}
                          · {cargo.weightKg} {t('questUi.kg')}
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
              <div className="stop-quest-actions">
                <Button
                  variant={talks.length ? 'solid' : 'primary'}
                  shape="compact"
                  className="stop-quest-accept"
                  onClick={() => {
                    const result = session.acceptQuest(quest.id);
                    setMessage(
                      result === 'success' ? 'questUi.accepted' : questAcceptReasons[result],
                    );
                    if (result === 'success') {
                      setExpanded(undefined);
                      focusMenu();
                    }
                  }}
                >
                  {t('questUi.accept')}
                </Button>
                {session.canPlayPackingMiniGame(quest.id) && (
                  <>
                    <Button
                      variant="outline"
                      className="stop-quest-button"
                      onClick={() => onPack(quest.id)}
                    >
                      <Icon name="luggage" />
                      {t('questUi.packing')}
                    </Button>
                  </>
                )}
                <Button
                  variant="outline"
                  className="stop-quest-button"
                  onClick={() => {
                    setExpanded(undefined);
                    setMessage(undefined);
                    focusMenu();
                  }}
                >
                  {t('questUi.later')}
                </Button>
              </div>
              {session.canPlayPackingMiniGame(quest.id) && (
                <p className="stop-quest-hint">
                  {t('questUi.packingHint').replace('{amount}', money(PACKING_BONUS_VND))}
                </p>
              )}
            </Card>
          )}
        </div>
      ))}
      {message && <p role="status">{t(message)}</p>}
    </div>
  );
}
