import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { FinishedTrip } from '@phuot/shared';
import { t } from '../i18n';
import { BrocadeStrip } from '../ui/BrocadeStrip';
import { LeftPage } from './LeftPage';
import { RightPage } from './RightPage';
import { useLocale } from '../i18n/locale-store';
import { initAlbum, usePhotoStore } from '../photo/photo-service';
import { canSharePicture } from './share-file';
import { renderSharePicture } from './share-picture';
import { SharePicture, type PreparedPicture } from './SharePicture';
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
  const locale = useLocale();
  const [prepared, setPrepared] = useState<{
    trip: FinishedTrip;
    locale: string;
    attempt: number;
    picture?: PreparedPicture;
    failed: boolean;
  }>();
  const [attempt, setAttempt] = useState(0);
  const current =
    prepared?.trip === trip && prepared.locale === locale && prepared.attempt === attempt
      ? prepared
      : undefined;
  const picture = current?.picture;
  const failed = current?.failed ?? false;
  const [share, setShare] = useState<{ mode: 'save' | 'share'; trigger: HTMLButtonElement }>();
  const closeShare = useCallback(() => setShare(undefined), []);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  useEffect(() => {
    let active = true;
    void initAlbum()
      .then(() => {
        if (!active) return undefined;
        const latest = usePhotoStore
          .getState()
          .album.filter((photo) => photo.meta.tripId === albumId)
          .sort(
            (a, b) => b.meta.createdAt - a.meta.createdAt || b.meta.id.localeCompare(a.meta.id),
          )[0];
        return renderSharePicture(trip, locale, latest);
      })
      .then((result) => {
        if (active && result)
          setPrepared({ trip, locale, attempt, picture: result, failed: false });
      })
      .catch(() => {
        if (active) setPrepared({ trip, locale, attempt, failed: true });
      });
    return () => {
      active = false;
    };
  }, [trip, albumId, locale, attempt]);
  useEffect(() => {
    restartRef.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      if (document.querySelector('[data-journal-share]')) return;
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
      const buttons = Array.from(
        dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
      );
      const items = [
        ...buttons.filter((button) => button === restartRef.current),
        ...buttons.filter(
          (button) =>
            button !== restartRef.current && !button.hasAttribute('data-journal-share-trigger'),
        ),
        ...buttons.filter((button) => button.hasAttribute('data-journal-share-trigger')),
      ];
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
        inert={Boolean(share)}
        aria-hidden={share ? true : undefined}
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
          <div className="journal-share-buttons">
            <button
              type="button"
              className="journal-share-secondary"
              data-journal-share-trigger
              onClick={(event) => setShare({ mode: 'save', trigger: event.currentTarget })}
            >
              {t('journal.savePortrait')}
            </button>
            {picture && canSharePicture(picture.file) && (
              <button
                type="button"
                className="journal-share-secondary"
                data-journal-share-trigger
                onClick={(event) => setShare({ mode: 'share', trigger: event.currentTarget })}
              >
                {t('journal.sendFriend')}
              </button>
            )}
          </div>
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
      {share && (
        <SharePicture
          mode={share.mode}
          picture={picture}
          failed={failed}
          onRetry={retry}
          onClose={closeShare}
          returnFocus={share.trigger}
        />
      )}
      {/* Right after a trip the ride screen shows this credit; from the title there is no ride. */}
      {onClose && <p className="journal-credit">{t('world.attribution')}</p>}
    </div>
  );
}
