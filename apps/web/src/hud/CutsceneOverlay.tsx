import { useEffect } from 'react';
import { t, type MessageKey } from '../i18n';
import { vi } from '../i18n/vi';
import { en } from '../i18n/en';
import { useGameStore } from '../state/game-store';
import { BrocadeStrip } from '../ui/BrocadeStrip';
import { Icon } from '../ui/icons';
import './cutscene.css';

function isMessageKey(key: string): key is MessageKey {
  return Object.hasOwn(vi, key) && Object.hasOwn(en, key);
}

export function CutsceneOverlay() {
  const active = useGameStore((state) => state?.session.cutscene);
  const running = Boolean(active);
  useEffect(() => {
    if (!running) return;
    const skip = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.isComposing ||
        event.defaultPrevented ||
        (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest('input, textarea, select'))) ||
        (event.code !== 'Space' && event.code !== 'Escape')
      )
        return;
      event.preventDefault();
      useGameStore.getState()?.session.endCutscene();
    };
    window.addEventListener('keydown', skip);
    return () => window.removeEventListener('keydown', skip);
  }, [running]);
  if (!active) return null;
  return (
    <div className="cutscene-overlay ui-on-indigo" data-testid="cutscene-overlay">
      <div className="cutscene-bar cutscene-top" aria-hidden="true">
        <BrocadeStrip />
      </div>
      <div className="cutscene-subtitles" role="status" aria-live="polite">
        {active.subtitleKeys.filter(isMessageKey).map((key) => (
          <p key={key}>{t(key)}</p>
        ))}
      </div>
      <div className="cutscene-bar cutscene-bottom">
        <button
          type="button"
          aria-label={t('cutscene.skip')}
          onClick={() => useGameStore.getState()?.session.endCutscene()}
        >
          <Icon name="arrow-right" size={22} />
          {t('cutscene.skip')} <small className="hud-keys">{t('cutscene.skipHint')}</small>
        </button>
      </div>
    </div>
  );
}
