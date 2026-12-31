import { useEffect, useRef } from 'react';
import { finishedTripFrom } from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { albumTripId } from '../photo/photo-service';
import { clearSave } from '../lib/save-storage';
import { clearGroupSave } from '../lib/group-save-storage';
import { t } from '../i18n';
import { PASSPORT_DEV_PARAMS } from '../ride/trip-url';
import { TripBook } from '../journal/TripBook';

export function TripSummary() {
  const session = useGameStore((s) => s?.session);
  const dialog = useRef<HTMLDivElement>(null);
  const restart = useRef<HTMLButtonElement>(null);
  if (!session) return null;
  const albumId = albumTripId(session);
  // Debug rides have no saved trip ID. Build the same read-only snapshot without archiving it.
  const trip = finishedTripFrom(
    { ...session.toSave(), tripId: albumId },
    {
      group: session.group !== undefined,
      endedByCliff: session.endedByCliff,
      stranded: session.tandemRole === 'walker',
      titles: session.tripTitles,
    },
  );
  const onRestart = () => {
    // Group departures clear only their slot; solo dev rides preserve the real trip save.
    if (session.group) {
      if (session.groupPersistent) clearGroupSave();
    } else if (session.persistent) clearSave();
    window.location.assign(window.location.pathname);
  };
  if (!trip) return <SummaryFallback onRestart={onRestart} endedByCliff={session.endedByCliff} />;
  const query = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  return (
    <TripBook
      trip={trip}
      albumId={albumId}
      dialogRef={dialog}
      restartRef={restart}
      showPassport={!PASSPORT_DEV_PARAMS.some((key) => query.has(key))}
      onRestart={onRestart}
    />
  );
}

/** Even an unreadable snapshot must leave the player a way home. */
export function SummaryFallback({
  onRestart,
  endedByCliff,
}: {
  onRestart: () => void;
  endedByCliff: boolean;
}) {
  const restart = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    restart.current?.focus();
    const key = (event: KeyboardEvent) => {
      event.stopImmediatePropagation();
      if (event.key === 'Tab') {
        event.preventDefault();
        restart.current?.focus();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
  return (
    <div className="summary-backdrop">
      <div
        className="journal-fallback"
        role="dialog"
        aria-modal="true"
        aria-labelledby="summary-title"
        aria-describedby="summary-welcome"
      >
        <h2 id="summary-title">{t(endedByCliff ? 'summary.cliffTitle' : 'journal.finished')}</h2>
        <p id="summary-welcome">{t(endedByCliff ? 'summary.cliffReason' : 'summary.welcome')}</p>
        <button ref={restart} type="button" className="journal-restart" onClick={onRestart}>
          {t('summary.restart')}
        </button>
      </div>
    </div>
  );
}
