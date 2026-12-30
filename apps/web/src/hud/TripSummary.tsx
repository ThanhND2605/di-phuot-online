import { useEffect, useRef } from 'react';
import { finishedTripFrom } from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { albumTripId } from '../photo/photo-service';
import { clearSave } from '../lib/save-storage';
import { clearGroupSave } from '../lib/group-save-storage';
import { TripBook } from '../journal/TripBook';

export function TripSummary() {
  const session = useGameStore((s) => s?.session);
  const dialog = useRef<HTMLDivElement>(null);
  const restart = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    restart.current?.focus();
    const key = (event: KeyboardEvent) => {
      // Capture shortcuts before the riding runtime; keyup still releases held keys.
      event.stopImmediatePropagation();
      if (event.code !== 'Tab') return;
      event.preventDefault();
      const items = Array.from(
        dialog.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
      );
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(index + (event.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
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
  if (!trip) return null;
  return (
    <TripBook
      trip={trip}
      albumId={albumId}
      dialogRef={dialog}
      restartRef={restart}
      onRestart={() => {
        // Group departures clear only their slot; solo dev rides preserve the real trip save.
        if (session.group) {
          // Dev-URL group rides never own the slot, so they must not erase a real group trip.
          if (session.groupPersistent) clearGroupSave();
        } else if (session.persistent) clearSave();
        window.location.assign(window.location.pathname);
      }}
    />
  );
}
