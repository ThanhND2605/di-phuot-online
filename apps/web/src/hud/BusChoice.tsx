import { useEffect, useRef } from 'react';
import { t } from '../i18n';
import { touchInput } from '../lib/touch-input';
import { useGameStore } from '../state/game-store';

export function BusChoice() {
  const session = useGameStore((s) => s?.session);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    const element = dialog.current;
    element?.querySelector('button')?.focus();
    const key = (event: KeyboardEvent) => {
      // Capture riding shortcuts while awaiting a decision; keyup still releases the throttle.
      event.stopImmediatePropagation();
      if (event.code === 'Escape') event.preventDefault();
      if (event.repeat || event.isComposing) return;
      const current = useGameStore.getState()?.session;
      if (event.code === 'Digit1' || event.code === 'Digit2') {
        event.preventDefault();
        if (event.code === 'Digit1') current?.chooseBus();
        else current?.chooseContinue();
      }
      if (event.code !== 'Tab') return;
      event.preventDefault();
      const buttons = Array.from(element?.querySelectorAll('button') ?? []);
      const index = buttons.findIndex((button) => button === document.activeElement);
      buttons[(index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  if (!session) return null;
  const loop = session.content.network?.segments.find(
    (segment) => segment.id === session.content.trip?.loopSegmentId,
  );
  const km = String(Math.round((loop?.lengthM ?? 0) / 1000));
  return (
    <div className="poi-backdrop bus-choice-backdrop">
      <div
        ref={dialog}
        className="hud-panel poi-menu event-card bus-choice"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bus-choice-title"
        aria-describedby={touchInput() ? 'bus-choice-body' : 'bus-choice-body bus-choice-keys'}
        data-testid="bus-choice"
      >
        <span className="event-emoji" aria-hidden="true">
          🚌
        </span>
        <h2 id="bus-choice-title">{t('busChoice.title')}</h2>
        <p id="bus-choice-body">{t('busChoice.body').replace('{km}', km)}</p>
        <button className="poi-button" onClick={() => session.chooseBus()}>
          {t('busChoice.bus')}
        </button>
        <button className="poi-button" onClick={() => session.chooseContinue()}>
          {t('busChoice.continue').replace('{km}', km)}
        </button>
        <p id="bus-choice-keys" className="hud-keys">
          {t('busChoice.keys')}
        </p>
      </div>
    </div>
  );
}
