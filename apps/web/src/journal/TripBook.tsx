import { useEffect, useRef, type RefObject } from 'react';
import type { FinishedTrip } from '@phuot/shared';
import { t } from '../i18n';
import { BrocadeStrip } from '../ui/BrocadeStrip';
import { LeftPage } from './LeftPage';
import { RightPage } from './RightPage';
import './journal.css';

export function TripBook({
  trip,
  albumId,
  onRestart,
  onClose,
  previousTrip,
  nextTrip,
  tripPosition,
  showPassport = true,
  dialogRef: suppliedDialog,
  restartRef: suppliedRestart,
}: {
  trip: FinishedTrip;
  albumId: string;
  onRestart?: () => void;
  onClose?: () => void;
  previousTrip?: () => void;
  nextTrip?: () => void;
  tripPosition?: string;
  showPassport?: boolean;
  dialogRef?: RefObject<HTMLDivElement | null>;
  restartRef?: RefObject<HTMLButtonElement | null>;
}) {
  const localDialog = useRef<HTMLDivElement>(null);
  const localRestart = useRef<HTMLButtonElement>(null);
  const dialogRef = suppliedDialog ?? localDialog;
  const restartRef = suppliedRestart ?? localRestart;
  useEffect(() => {
    restartRef.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      // Let an expanded photo consume Escape before closing a reopened book.
      if (event.key === 'Escape' && dialogRef.current?.querySelector('[aria-expanded="true"]'))
        return;
      event.stopImmediatePropagation();
      const expanded =
        dialogRef.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]');
      if (expanded && event.key === 'Tab') {
        event.preventDefault();
        expanded.focus();
        return;
      }
      if (event.key === 'Escape' && onClose) {
        event.preventDefault();
        onClose();
      }
      if (event.key !== 'Tab') return;
      event.preventDefault();
      const items = Array.from(
        dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
      );
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(index + (event.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [dialogRef, restartRef, onClose]);
  return (
    <div className={`summary-backdrop${onClose ? ' journal-reopened' : ''}`}>
      <div
        ref={dialogRef}
        className="trip-summary journal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="summary-title"
        aria-describedby="summary-welcome"
      >
        <div className="journal-book">
          <svg
            className="journal-paper-frame"
            viewBox="0 0 1164 616"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d="M12 24C192 12 402 12 582 28V602C402 588 192 588 12 598Z" />
            <path d="M1152 24C972 12 762 12 582 28V602C762 588 972 588 1152 598Z" />
          </svg>
          <BrocadeStrip />
          <div className="journal-pages">
            <LeftPage trip={trip} />
            <RightPage
              key={trip.tripId}
              trip={trip}
              albumId={albumId}
              reopened={Boolean(onClose)}
              showPassport={showPassport}
            />
          </div>
          <BrocadeStrip />
        </div>
        <footer className="journal-footer">
          {onClose ? (
            <>
              <nav className="journal-trip-pager" aria-label={t('journal.trips')}>
                {(previousTrip || nextTrip) && (
                  <>
                    <button type="button" disabled={!previousTrip} onClick={previousTrip}>
                      {t('journal.previousTrip')}
                    </button>
                    <span aria-live="polite">{tripPosition}</span>
                    <button type="button" disabled={!nextTrip} onClick={nextTrip}>
                      {t('journal.nextSavedTrip')}
                    </button>
                  </>
                )}
              </nav>
              <button type="button" ref={restartRef} className="journal-restart" onClick={onClose}>
                {t('journal.close')}
              </button>
            </>
          ) : (
            <>
              <p>{t('journal.nextTrip')}</p>
              <button
                type="button"
                ref={restartRef}
                className="journal-restart"
                onClick={onRestart}
              >
                {t('summary.restart')}
              </button>
            </>
          )}
        </footer>
      </div>
      {/* Right after a trip the ride screen shows this credit; from the title there is no ride. */}
      {onClose && <p className="journal-credit">{t('world.attribution')}</p>}
    </div>
  );
}
