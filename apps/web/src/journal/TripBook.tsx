import { useEffect, useRef, useState, type RefObject } from 'react';
import type { FinishedTrip } from '@phuot/shared';
import { t } from '../i18n';
import { initAlbum, usePhotoStore } from '../photo/photo-service';
import type { AlbumPhoto } from '../lib/album-db';
import { BrocadeStrip } from '../ui/BrocadeStrip';
import { Icon } from '../ui/icons';
import { LeftPage } from './LeftPage';
import './journal.css';

function Memory({ photo }: { photo: AlbumPhoto }) {
  const image = useRef<HTMLImageElement>(null);
  const [large, setLarge] = useState(false);
  useEffect(() => {
    const url = URL.createObjectURL(photo.blob);
    if (image.current) image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [photo.blob]);
  const name = t('summary.memory').replace(
    '{km}',
    (photo.meta.distM / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 }),
  );
  return (
    <article className={`summary-memory${large ? ' summary-memory-large' : ''}`}>
      <button
        type="button"
        onClick={() => setLarge(!large)}
        aria-expanded={large}
        aria-label={name}
      >
        <img ref={image} alt={name} />
        <span>{t(large ? 'summary.collapse' : 'summary.enlarge')}</span>
      </button>
    </article>
  );
}

export function TripBook({
  trip,
  albumId,
  onRestart,
  dialogRef,
  restartRef,
}: {
  trip: FinishedTrip;
  albumId: string;
  onRestart: () => void;
  dialogRef?: RefObject<HTMLDivElement | null>;
  restartRef?: RefObject<HTMLButtonElement | null>;
}) {
  const album = usePhotoStore((s) => s.album);
  useEffect(() => {
    void initAlbum();
  }, []);
  const photos = album
    .filter((p) => p.meta.tripId === albumId)
    .sort((a, b) => b.meta.createdAt - a.meta.createdAt);
  return (
    <div className="summary-backdrop">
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
            <section
              className="journal-page journal-right summary-album"
              aria-labelledby="summary-album-title"
            >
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
                  <Icon name="camera" size={32} />
                  {t('summary.empty')}
                </p>
              )}
            </section>
          </div>
          <BrocadeStrip />
        </div>
        <footer className="journal-footer">
          <p>{t('journal.nextTrip')}</p>
          <button type="button" ref={restartRef} className="journal-restart" onClick={onRestart}>
            {t('summary.restart')}
          </button>
        </footer>
      </div>
    </div>
  );
}
