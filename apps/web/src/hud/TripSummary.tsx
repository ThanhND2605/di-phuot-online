import { useEffect, useRef, useState } from 'react';
import { tripSummary } from '@phuot/shared';
import { t, type MessageKey } from '../i18n';
import { useGameStore } from '../state/game-store';
import { albumTripId, initAlbum, usePhotoStore } from '../photo/photo-service';
import type { AlbumPhoto } from '../lib/album-db';
import { clearSave } from '../lib/save-storage';
import { clearGroupSave } from '../lib/group-save-storage';
import { money } from './StopMenu';

const titleKeys: Record<string, MessageKey> = {
  'shuttlecock-ace': 'minigame.shuttlecock.ace',
};

function Memory({ photo }: { photo: AlbumPhoto }) {
  const image = useRef<HTMLImageElement>(null);
  const [large, setLarge] = useState(false);
  useEffect(() => {
    const url = URL.createObjectURL(photo.blob);
    if (image.current) image.current.src = url;
    // Each mounted card owns its URL, including when the album replaces a blob.
    return () => URL.revokeObjectURL(url);
  }, [photo.blob]);
  return (
    <article className={`summary-memory${large ? ' summary-memory-large' : ''}`}>
      <button onClick={() => setLarge(!large)} aria-expanded={large}>
        <img
          ref={image}
          alt={t('summary.memory').replace(
            '{km}',
            (photo.meta.distM / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 }),
          )}
        />
        <span>{t(large ? 'summary.collapse' : 'summary.enlarge')}</span>
      </button>
    </article>
  );
}

export function TripSummary() {
  const session = useGameStore((s) => s?.session);
  const album = usePhotoStore((s) => s.album);
  const dialog = useRef<HTMLDivElement>(null);
  const restart = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    void initAlbum();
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
  // Shared logic owns rounding and elapsed time; this screen only formats its output.
  const summary = tripSummary(session.stats, session.state);
  const duration = (hours: number, minutes: number) =>
    t('summary.hoursMinutes').replace('{h}', String(hours)).replace('{m}', String(minutes));
  const gameTime =
    (summary.days ? `${t('summary.days').replace('{n}', String(summary.days))} ` : '') +
    duration(summary.hours, summary.minutes);
  const playTime =
    summary.playMinutes >= 60
      ? duration(Math.floor(summary.playMinutes / 60), summary.playMinutes % 60)
      : t('summary.minutes').replace('{n}', String(summary.playMinutes));
  const titles = session.tripTitles.flatMap((id) => {
    const key = titleKeys[id];
    return key ? [t(key)] : [];
  });
  const photos = album
    .filter((photo) => photo.meta.tripId === albumTripId(session))
    .sort((a, b) => b.meta.createdAt - a.meta.createdAt);
  const metrics = [
    [
      'distance',
      'summary.distance',
      `${summary.distanceKm.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${t('world.km')}`,
    ],
    ['game', 'summary.gameTime', gameTime],
    ['play', 'summary.playTime', playTime],
    ['breakdowns', 'summary.breakdowns', String(summary.breakdowns)],
    ['money', 'summary.money', money(summary.moneyVnd)],
  ] as const;
  return (
    <div className="summary-backdrop">
      <div
        ref={dialog}
        className="hud-panel trip-summary"
        role="dialog"
        aria-modal="true"
        aria-labelledby="summary-title"
        aria-describedby="summary-welcome"
      >
        <header className="summary-heading">
          <span className="summary-stamp" aria-hidden="true">
            ✿
          </span>
          <p className="summary-route">{t('photo.route')}</p>
          <h2 id="summary-title">
            {t(
              session.endedByCliff
                ? 'summary.cliffTitle'
                : session.stats.finishKind === 'loop'
                  ? 'summary.titleLoop'
                  : // A stranded rider taking the bus home ends wherever the rental point is.
                    session.tandemRole === 'walker'
                    ? 'summary.titleStranded'
                    : 'summary.title',
            )}
          </h2>
          <p id="summary-welcome">
            {t(session.endedByCliff ? 'summary.cliffReason' : 'summary.welcome')}
          </p>
        </header>
        <dl className="summary-metrics">
          {metrics.map(([id, label, value]) => (
            <div key={id}>
              <dt>{t(label)}</dt>
              <dd data-testid={`summary-${id}`}>{value}</dd>
            </div>
          ))}
        </dl>
        {titles.length > 0 && (
          <p className="summary-titles" data-testid="summary-titles">
            <span aria-hidden="true">🏸 </span>
            {t('summary.titles')} {titles.join(', ')}
          </p>
        )}
        <section className="summary-album" aria-labelledby="summary-album-title">
          <h3 id="summary-album-title">
            {t('summary.album')} <span>{photos.length}</span>
          </h3>
          <p className="summary-hint">{t('summary.order')}</p>
          {photos.length ? (
            <div className="summary-grid">
              {photos.map((photo) => (
                <Memory key={photo.meta.id} photo={photo} />
              ))}
            </div>
          ) : (
            <p className="summary-empty">
              <span aria-hidden="true">☀</span>
              {t('summary.empty')}
            </p>
          )}
        </section>
        <footer className="summary-footer">
          <button
            ref={restart}
            className="poi-button summary-restart"
            onClick={() => {
              // Group departures clear only their slot; solo dev rides preserve the real trip save.
              if (session.group) {
                // Dev-URL group rides never own the slot, so they must not erase a real group trip.
                if (session.groupPersistent) clearGroupSave();
              } else if (session.persistent) clearSave();
              window.location.assign(window.location.pathname);
            }}
          >
            {t('summary.restart')}
          </button>
        </footer>
      </div>
    </div>
  );
}
