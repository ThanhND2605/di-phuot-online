import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { haGiangNetwork } from '@phuot/content';
import { stampKeyId, timeOfDay, type FinishedTrip } from '@phuot/shared';
import { t } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import type { AlbumPhoto } from '../lib/album-db';
import { usePassport } from '../passport/PassportProvider';
import { Stamp } from '../passport/stamps/Stamp';
import { initAlbum, usePhotoStore } from '../photo/photo-service';
import { Icon } from '../ui/icons';
import { metPeople } from './met-people';
import { PersonFace } from './PersonFace';

function Memory({ photo }: { photo: AlbumPhoto }) {
  const locale = useLocale();
  const image = useRef<HTMLImageElement>(null);
  const [large, setLarge] = useState(false);
  useEffect(() => {
    const url = URL.createObjectURL(photo.blob);
    if (image.current) image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [photo.blob]);
  useEffect(() => {
    if (!large) return;
    const collapse = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setLarge(false);
    };
    window.addEventListener('keydown', collapse, true);
    return () => window.removeEventListener('keydown', collapse, true);
  }, [large]);
  const km = (photo.meta.distM / 1000).toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US', {
    maximumFractionDigits: 1,
  });
  const name = t('summary.memory').replace('{km}', km);
  const stop = haGiangNetwork.segments
    .flatMap((segment) => segment.stops)
    .find((entry) => entry.id === photo.meta.stopId);
  const place = stop?.name ?? t('journal.atKm').replace('{km}', km);
  const { hour, minute } = timeOfDay(photo.meta.clockMin);
  return (
    <article className={`summary-memory${large ? ' summary-memory-large' : ''}`}>
      <button
        type="button"
        onClick={() => setLarge(!large)}
        aria-expanded={large}
        aria-label={name}
        title={t(large ? 'summary.collapse' : 'summary.enlarge')}
      >
        <img ref={image} alt={name} />
        <span>
          {place} · {hour}:{String(minute).padStart(2, '0')}
        </span>
      </button>
    </article>
  );
}

/** The last stamp and the end of the trip are written moments apart. */
const LAST_STEP_MS = 5000;

function PassportMarks({ trip, reopened }: { trip: FinishedTrip; reopened: boolean }) {
  const { passport, catalog } = usePassport();
  const state = useStore(passport);
  const [inked, setInked] = useState(false);
  const byKey = new Map(
    [...state.unbound, ...state.pending, ...state.confirmed].map((stamp) => [
      stampKeyId(stamp),
      stamp,
    ]),
  );
  const earned = catalog
    .flatMap((entry) => {
      const stamp = byKey.get(stampKeyId(entry));
      // Right after a trip every stamp belongs here, even one earned in its very last step.
      return stamp && (!reopened || Date.parse(stamp.visitedAt) <= trip.finishedAt + LAST_STEP_MS)
        ? [{ ...entry, visitedAt: stamp.visitedAt }]
        : [];
    })
    .sort((a, b) => Date.parse(b.visitedAt) - Date.parse(a.visitedAt));
  if (!earned.length) return null;
  const lastOnRoute = earned.find((entry) =>
    trip.stats.journal?.legs.some(
      (leg) =>
        leg.segmentId === entry.segmentId &&
        entry.distM >= Math.min(leg.fromM, leg.toM) - 100 &&
        entry.distM <= Math.max(leg.fromM, leg.toM) + 100,
    ),
  );
  // The ritual changes only this screen. The passport already owns every mark shown here.
  const final = lastOnRoute ?? earned[0]!;
  const visible = [
    ...earned
      .filter((entry) => entry !== final)
      .slice(0, 4)
      .reverse(),
    final,
  ];
  return (
    <section className="journal-passport" aria-labelledby="journal-stamps-title">
      <div className="journal-section-heading">
        <h3 id="journal-stamps-title">{t('journal.stamps')}</h3>
        <span>
          {t('journal.stampCount')
            .replace('{n}', String(earned.length))
            .replace('{total}', String(catalog.length))}
        </span>
      </div>
      <ul className="journal-stamps">
        {visible.map((entry) => (
          <li key={stampKeyId(entry)} aria-label={entry.name}>
            {entry === final && lastOnRoute && !reopened ? (
              <button
                type="button"
                className={`journal-stamp-button${inked ? ' journal-inked' : ''}`}
                aria-label={t('journal.ink')}
                aria-pressed={inked}
                onClick={() => setInked(true)}
              >
                {inked ? (
                  <Stamp id={entry.stopId} size={88} earned />
                ) : (
                  <>
                    <Icon name="stamp" size={36} />
                    <span>{t('journal.ink')}</span>
                  </>
                )}
              </button>
            ) : (
              <Stamp id={entry.stopId} size={88} earned />
            )}
          </li>
        ))}
      </ul>
      <p className="journal-sr-only" role="status">
        {inked ? t('journal.inkDone') : ''}
      </p>
    </section>
  );
}

export function RightPage({
  trip,
  albumId,
  reopened,
  showPassport,
}: {
  trip: FinishedTrip;
  albumId: string;
  reopened: boolean;
  showPassport: boolean;
}) {
  const locale = useLocale();
  const album = usePhotoStore((state) => state.album);
  const [page, setPage] = useState(0);
  useEffect(() => {
    void initAlbum();
  }, []);
  const photos = album
    .filter((photo) => photo.meta.tripId === albumId)
    .sort((a, b) => b.meta.createdAt - a.meta.createdAt || b.meta.id.localeCompare(a.meta.id));
  const start = Math.min(page * 2, Math.max(0, Math.ceil(photos.length / 2) - 1) * 2);
  const { people, remaining } = metPeople(trip.helpedQuestIds, locale);
  return (
    <section className="journal-page journal-right" aria-label={t('journal.memories')}>
      <section className="summary-album" aria-labelledby="summary-album-title">
        <h3 id="summary-album-title" className="journal-sr-only">
          {t('summary.album')} {photos.length}
        </h3>
        {photos.length ? (
          <div className="summary-grid">
            {photos.slice(start, start + 2).map((photo) => (
              <Memory key={photo.meta.id} photo={photo} />
            ))}
          </div>
        ) : (
          <p className="summary-empty">
            <Icon name="camera" size={32} />
            {t('summary.empty')}
          </p>
        )}
        {photos.length > 2 && (
          <nav className="journal-photo-pager" aria-label={t('journal.photoPages')}>
            <button
              type="button"
              disabled={start === 0}
              aria-label={t('journal.previousPhotos')}
              onClick={() => setPage(start / 2 - 1)}
            >
              <Icon name="chevron-left" size={18} />
            </button>
            <span aria-live="polite">
              {t('journal.photoCount')
                .replace('{from}', String(start + 1))
                .replace('{to}', String(Math.min(start + 2, photos.length)))
                .replace('{total}', String(photos.length))}
            </span>
            <button
              type="button"
              disabled={start + 2 >= photos.length}
              aria-label={t('journal.nextPhotos')}
              onClick={() => setPage(start / 2 + 1)}
            >
              <Icon name="chevron-right" size={18} />
            </button>
          </nav>
        )}
      </section>
      <section className="journal-people" aria-labelledby="journal-people-title">
        <div className="journal-section-heading">
          <h3 id="journal-people-title">{t('journal.metPeople')}</h3>
          {remaining > 0 && (
            <span>{t('journal.morePeople').replace('{n}', String(remaining))}</span>
          )}
        </div>
        {people.length ? (
          <ul className="journal-people-list">
            {people.map((person) => (
              <li key={person.questId}>
                <div className="journal-person-heading">
                  <PersonFace person={person.appearance} />
                  <p>
                    <strong>{person.name}</strong>
                    {person.job && <span>{person.job}</span>}
                  </p>
                </div>
                <blockquote>“{person.thanks}”</blockquote>
              </li>
            ))}
          </ul>
        ) : (
          <p className="journal-quiet">{t('journal.noPeople')}</p>
        )}
      </section>
      {showPassport && <PassportMarks trip={trip} reopened={reopened} />}
    </section>
  );
}
