import { useEffect, useRef } from 'react';
import { t } from '../i18n';
import { touchInput } from '../lib/touch-input';
import { useGameStore } from '../state/game-store';
import { Button } from '../ui/Button';
import { BrocadeStrip } from '../ui/BrocadeStrip';
import { Icon } from '../ui/icons';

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
    <div className="poi-backdrop event-backdrop bus-choice-backdrop">
      <div
        ref={dialog}
        className="ui-card ui-on-indigo poi-menu event-card bus-choice"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bus-choice-title"
        aria-describedby={touchInput() ? 'bus-choice-body' : 'bus-choice-body bus-choice-keys'}
        data-testid="bus-choice"
      >
        <BrocadeStrip />
        <div className="event-content">
          <div className="event-art">
            <Icon name="bus" size={52} />
          </div>
          <h2 id="bus-choice-title">{t('busChoice.title')}</h2>
          <p id="bus-choice-body">{t('busChoice.body').replace('{km}', km)}</p>
          <div className="bus-choice-actions">
            <Button
              variant="primary"
              shape="compact"
              className="bus-choice-action"
              onClick={() => session.chooseBus()}
            >
              <Icon name="bus" size={36} />
              {t('busChoice.bus')}
              <kbd className="hud-keys" aria-hidden="true">
                1
              </kbd>
            </Button>
            <Button
              variant="outline"
              className="bus-choice-action"
              onClick={() => session.chooseContinue()}
            >
              <Icon name="motorbike" size={36} />
              {t('busChoice.continue').replace('{km}', km)}
              <kbd className="hud-keys" aria-hidden="true">
                2
              </kbd>
            </Button>
          </div>
          <p id="bus-choice-keys" className="hud-keys">
            {t('busChoice.keys')}
          </p>
        </div>
      </div>
    </div>
  );
}
