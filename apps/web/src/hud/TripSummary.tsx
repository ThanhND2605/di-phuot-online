import { useEffect, useRef, useState } from 'react';
import { finishedTripFrom, type FinishedTrip } from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { albumTripId } from '../photo/photo-service';
import { clearSave } from '../lib/save-storage';
import { clearGroupSave } from '../lib/group-save-storage';
import { t } from '../i18n';
import { PASSPORT_DEV_PARAMS } from '../ride/trip-url';
import { TripBook } from '../journal/TripBook';
import type { SimSession } from '../ride/sim-session';

/**
 * The ride reports about once a second after the end too, and every copy carries a new save time.
 * Keep the first copy until the trip itself changes: the book draws its picture from this object.
 */
function useSteadyTrip(made: FinishedTrip | null): FinishedTrip | null {
  const content = made && JSON.stringify({ ...made, finishedAt: 0 });
  const [kept, setKept] = useState({ content, trip: made });
  if (kept.content === content) return kept.trip;
  setKept({ content, trip: made });
  return made;
}

export function TripSummary() {
  const session = useGameStore((s) => s?.session);
  return session ? <FinishedSummary session={session} /> : null;
}

function FinishedSummary({ session }: { session: SimSession }) {
  const dialog = useRef<HTMLDivElement>(null);
  const restart = useRef<HTMLButtonElement>(null);
  const albumId = albumTripId(session);
  // Debug rides have no saved trip ID. Build the same read-only snapshot without archiving it.
  const trip = useSteadyTrip(
    finishedTripFrom(
      { ...session.toSave(), tripId: albumId },
      {
        group: session.group !== undefined,
        endedByCliff: session.endedByCliff,
        stranded: session.tandemRole === 'walker',
        titles: session.tripTitles,
      },
    ),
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
