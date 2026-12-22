import { useEffect, useState } from 'react';
import { questMapMarks, samePlace, poiSegmentId, type QuestAcceptReason } from '@phuot/shared';
import { t, type MessageKey } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { useGameStore } from '../state/game-store';
import { money } from './StopMenu';

const reasons: Record<QuestAcceptReason | 'unavailable', MessageKey> = {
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

export function StopQuests({ focusMenu }: { focusMenu: () => void }) {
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
  const { session, menu } = snapshot;
  const talks = session.questTalks;
  const place = {
    kind: 'osmId' in menu ? ('poi' as const) : ('stop' as const),
    segmentId:
      'osmId' in menu
        ? poiSegmentId(menu, session.route.id)
        : (session.content.network?.segments.find((segment) =>
            segment.stops.some((stop) => stop === menu),
          )?.id ?? session.route.id),
    id: menu.id,
  };
  const targetIds =
    questMapMarks(session.content.quests, snapshot.questLog, session.seasonId).find(
      (mark) => mark.kind === 'target' && samePlace(mark.place, place),
    )?.questIds ?? [];
  return (
    <div className="stop-quests">
      {talks.length > 0 && (
        <button
          className="poi-button quest-talk"
          onClick={() => {
            session.talkQuest();
            focusMenu();
          }}
        >
          {t('questUi.talk')} ·{' '}
          {talks.map(({ questId }) => t(`quest.${questId}.title` as MessageKey)).join(', ')}
        </button>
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
          <button
            className="poi-button"
            aria-expanded={expanded === quest.id}
            onClick={() => {
              setExpanded(expanded === quest.id ? undefined : quest.id);
              setMessage(undefined);
            }}
          >
            ❗ {t(`quest.${quest.id}.title` as MessageKey)} ·{' '}
            {t(`quest.${quest.id}.giver` as MessageKey)}
          </button>
          {expanded === quest.id && (
            <div className="quest-offer">
              <p>{t(`quest.${quest.id}.offer` as MessageKey)}</p>
              <p>
                {t('questUi.reward')}: {money(quest.rewardVnd)}
              </p>
              {quest.keepsakeIds.map((id) => (
                <p key={id}>{t(`keepsake.${id}` as MessageKey)}</p>
              ))}
              <ul>
                {quest.steps
                  .flatMap((step) => (step.type === 'deliver' ? step.cargo : []))
                  .map((cargo) => (
                    <li key={cargo.id}>
                      {t(`cargo.${cargo.id}` as MessageKey)} ·{' '}
                      {cargo.size === 'small'
                        ? `${cargo.volumeL} ${t('questUi.liters')}`
                        : `${cargo.slots} ${t('questUi.slots')}`}{' '}
                      · {cargo.weightKg} {t('questUi.kg')}
                    </li>
                  ))}
              </ul>
              <button
                className="poi-button"
                onClick={() => {
                  const result = session.acceptQuest(quest.id);
                  setMessage(result === 'success' ? 'questUi.accepted' : reasons[result]);
                  if (result === 'success') {
                    setExpanded(undefined);
                    focusMenu();
                  }
                }}
              >
                {t('questUi.accept')}
              </button>
              <button
                className="poi-button"
                onClick={() => {
                  setExpanded(undefined);
                  setMessage(undefined);
                  focusMenu();
                }}
              >
                {t('questUi.later')}
              </button>
            </div>
          )}
        </div>
      ))}
      {message && <p role="status">{t(message)}</p>}
    </div>
  );
}
