import { KeepsakeCabinet } from './KeepsakeCabinet';
import { MAX_ACTIVE_QUESTS, questRewardVnd } from '@phuot/shared';
import { useEffect, useRef, useState } from 'react';
import { t, type MessageKey } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { useGameStore } from '../state/game-store';
import { money } from './StopMenu';

export function QuestLogPanel({ close }: { close: () => void }) {
  useLocale();
  const state = useGameStore();
  const session = state?.session;
  const dialog = useRef<HTMLDivElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const restoreAbandon = useRef<string | undefined>(undefined);
  const [tab, setTab] = useState<'quests' | 'keepsakes'>('quests');
  const [confirm, setConfirm] = useState<string>();
  const confirmRef = useRef(confirm);
  useEffect(() => {
    confirmRef.current = confirm;
  }, [confirm]);
  useEffect(() => {
    if (confirm !== undefined) cancelButton.current?.focus();
  }, [confirm]);
  useEffect(() => {
    const opener = document.activeElement;
    session?.setHudOverlay('quests', true);
    window.dispatchEvent(new Event('blur'));
    dialog.current?.querySelector('button')?.focus();
    const key = (event: KeyboardEvent) => {
      event.stopImmediatePropagation();
      if (event.code === 'Escape' || event.code === 'KeyJ') {
        event.preventDefault();
        if (!event.repeat) {
          if (event.code === 'Escape' && confirmRef.current) {
            restoreAbandon.current = confirmRef.current;
            setConfirm(undefined);
          } else close();
        }
      } else if (event.code === 'Tab') {
        event.preventDefault();
        const controls = Array.from(
          dialog.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
        );
        const index = controls.indexOf(document.activeElement as HTMLButtonElement);
        controls[(index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus();
      }
    };
    const up = (event: KeyboardEvent) => event.stopImmediatePropagation();
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', up, true);
    return () => {
      session?.setHudOverlay('quests', false);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('keyup', up, true);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [session, close]);
  if (!state || !session) return null;
  return (
    <div className="poi-backdrop">
      <div
        ref={dialog}
        className="hud-panel poi-menu quest-log"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quest-log-title"
        data-testid="quest-log"
      >
        <header className="poi-heading">
          <h2 id="quest-log-title">📜 {t('questUi.log')}</h2>
          <button className="poi-button" onClick={close}>
            {t('questUi.close')}
          </button>
        </header>
        <div className="cabinet-tabs" role="group" aria-label={t('questUi.log')}>
          <button
            className="poi-button"
            aria-pressed={tab === 'quests'}
            onClick={() => setTab('quests')}
          >
            {t('questUi.log')}
          </button>
          <button
            className="poi-button"
            aria-pressed={tab === 'keepsakes'}
            onClick={() => {
              setConfirm(undefined);
              setTab('keepsakes');
            }}
          >
            {t('cabinet.title')}
          </button>
        </div>
        {tab === 'keepsakes' ? (
          <KeepsakeCabinet />
        ) : (
          <>
            {!state.questLog.active.length && <p>{t('questUi.empty')}</p>}
            {state.questLog.active.map((progress) => {
              const quest = session.content.quests.find((q) => q.id === progress.questId);
              if (!quest) return null;
              const cargo = quest.steps
                .slice(progress.stepIndex)
                .flatMap((step) => (step.type === 'deliver' ? step.cargo : []));
              return (
                <article key={quest.id} className="quest-log-entry">
                  <h3>{t(`quest.${quest.id}.title` as MessageKey)}</h3>
                  <p>{t(`quest.${quest.id}.giver` as MessageKey)}</p>
                  <ol>
                    {quest.steps.map((step, index) => (
                      <li
                        key={step.id}
                        aria-current={index === progress.stepIndex ? 'step' : undefined}
                      >
                        {index <= progress.stepIndex && (
                          <strong>
                            {t(
                              index < progress.stepIndex ? 'questUi.completed' : 'questUi.current',
                            )}
                            :{' '}
                          </strong>
                        )}
                        {t(`quest.${quest.id}.step.${step.id}` as MessageKey)}
                      </li>
                    ))}
                  </ol>
                  <p>
                    {t('questUi.reward')}:{' '}
                    {money(questRewardVnd(quest, progress.damaged, progress.packingBonusVnd))}
                  </p>
                  {progress.packingBonusVnd !== undefined && (
                    <p>
                      {t('questUi.packingBonus').replace(
                        '{amount}',
                        money(progress.packingBonusVnd),
                      )}
                    </p>
                  )}
                  {progress.damaged && <p>{t('questUi.damaged')}</p>}
                  {quest.keepsakeIds.map((id) => (
                    <p key={id}>
                      {t('questUi.keepsake').replace('{name}', t(`keepsake.${id}` as MessageKey))}
                    </p>
                  ))}
                  {cargo.length > 0 && (
                    <>
                      <p>{t('questUi.carrying')}</p>
                      <ul>
                        {cargo.map((item) => (
                          <li key={item.id}>{t(`cargo.${item.id}` as MessageKey)}</li>
                        ))}
                      </ul>
                    </>
                  )}
                  {confirm === quest.id ? (
                    <div>
                      <p>{t('questUi.confirm')}</p>
                      <button
                        className="poi-button"
                        onClick={() => {
                          session.abandonQuest(quest.id);
                          setConfirm(undefined);
                          dialog.current?.querySelector('button')?.focus();
                        }}
                      >
                        {t('questUi.yes')}
                      </button>
                      <button
                        className="poi-button"
                        ref={cancelButton}
                        onClick={() => {
                          restoreAbandon.current = quest.id;
                          setConfirm(undefined);
                        }}
                      >
                        {t('questUi.cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      className="poi-button"
                      ref={(node) => {
                        if (node && restoreAbandon.current === quest.id) {
                          node.focus();
                          restoreAbandon.current = undefined;
                        }
                      }}
                      onClick={() => setConfirm(quest.id)}
                    >
                      {t('questUi.abandon')}
                    </button>
                  )}
                </article>
              );
            })}
            <footer>
              <p>
                {t('questUi.doneCount').replace('{count}', String(state.questLog.doneIds.length))}
              </p>
              <p>
                {t('questUi.count')
                  .replace('{count}', String(state.questLog.active.length))
                  .replace('{max}', String(MAX_ACTIVE_QUESTS))}
              </p>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
