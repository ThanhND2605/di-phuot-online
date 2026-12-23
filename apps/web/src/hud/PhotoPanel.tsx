import { useKeepsakeStore } from '../state/keepsake-store';
import { useCallback, useEffect, useRef, useState } from 'react';
import { photoOptions } from '@phuot/content';
import type { PhotoLabel } from '@phuot/shared';
import { t, type MessageKey } from '../i18n';
import { getLocale } from '../i18n/locale-store';
import { photoTitle } from '../photo/photo-title';
import { useGameStore } from '../state/game-store';
import {
  usePhotoStore,
  availablePhotoFrames,
  initAlbum,
  setPhotoFilter,
  setPhotoFrame,
  takePhoto,
  deleteFromAlbum,
  takeGroupCapture,
  cancelGroupCapture,
} from '../photo/photo-service';
import { currentGroupPhoto } from '../net/room-client';
import type { AlbumPhoto } from '../lib/album-db';

const days: MessageKey[] = [
  'hud.sun',
  'hud.mon',
  'hud.tue',
  'hud.wed',
  'hud.thu',
  'hud.fri',
  'hud.sat',
];
const names: Record<string, MessageKey> = {
  'ngoi-xe': 'photo.ngoi-xe',
  'vay-tay': 'photo.vay-tay',
  'chu-v': 'photo.chu-v',
  'dang-tay': 'photo.dang-tay',
  goc: 'photo.goc',
  'nang-am': 'photo.nang-am',
  'phim-cu': 'photo.phim-cu',
  'suong-som': 'photo.suong-som',
  'den-trang': 'photo.den-trang',
  'khong-khung': 'photo.khong-khung',
  polaroid: 'photo.polaroid',
  'buu-thiep': 'photo.buu-thiep',
  tem: 'photo.tem',
  'khung-hoang-hon': 'keepsake.khung-hoang-hon',
  'khung-anh-cu': 'keepsake.khung-anh-cu',
};
function format(label: PhotoLabel) {
  return {
    title: photoTitle(label, getLocale()),
    subtitle: `${t('photo.day')} ${label.day} · ${String(label.hour).padStart(2, '0')}:${String(label.minute).padStart(2, '0')} · ${t(days[label.weekday]!)}`,
  };
}
function AlbumImage({
  photo,
  large,
  onSelect,
  onDeleteFailed,
}: {
  photo: AlbumPhoto;
  large: boolean;
  onSelect: () => void;
  onDeleteFailed: () => void;
}) {
  const image = useRef<HTMLImageElement>(null);
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(photo.blob);
    if (image.current) image.current.src = url;
    if (link.current) link.current.href = url;
    return () => URL.revokeObjectURL(url);
  }, [photo.blob]);
  return (
    <article className={large ? 'photo-card photo-card-large' : 'photo-card'}>
      <button className="photo-thumbnail" onClick={onSelect} aria-expanded={large}>
        <img
          ref={image}
          alt={`${t('photo.memory')} · ${t('world.km')} ${(photo.meta.distM / 1000).toFixed(1)}`}
        />
      </button>
      <div className="photo-card-actions">
        <a ref={link} download={`phuot-chibi-${photo.meta.id}.png`}>
          {t('photo.download')}
        </a>
        <button
          onClick={() => {
            if (window.confirm(t('photo.confirmDelete'))) {
              void deleteFromAlbum(photo.meta.id).then(({ ok }) => {
                if (!ok) onDeleteFailed();
              });
            }
          }}
        >
          {t('photo.delete')}
        </button>
      </div>
    </article>
  );
}
export function PhotoPanel() {
  const owned = useKeepsakeStore((state) => state.owned);
  const frames = availablePhotoFrames(owned);
  const session = useGameStore((s) => s?.session);
  const poseId = useGameStore((s) => s?.session.photo?.poseId);
  const { filterId, frameId, album, status } = usePhotoStore();
  const [poseLocked, setPoseLocked] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      setPoseLocked(currentGroupPhoto()?.poseLocked() ?? false);
      timer = setTimeout(update, 100);
    };
    update();
    return () => clearTimeout(timer);
  }, []);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [toast, setToast] = useState('');
  const dialog = useRef<HTMLDivElement>(null);
  const albumButton = useRef<HTMLButtonElement>(null);
  const filter = photoOptions.filters.find((item) => item.id === filterId);
  const frame = frames.find((item) => item.id === frameId) ?? photoOptions.frames[0];
  useEffect(() => {
    useKeepsakeStore.getState().refresh();
    void initAlbum();
  }, []);
  useEffect(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-engine]');
    if (!canvas) return;
    const previous = canvas.style.filter;
    canvas.style.filter = filter?.css ?? 'none';
    return () => {
      canvas.style.filter = previous;
    };
  }, [filter]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 6500);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (!open) return;
    // Release camera keys held before the dialog opened; keyup must still reach the runtime.
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'])
      window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const opener = albumButton.current;
    dialog.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => opener?.focus();
  }, [open]);
  const capture = useCallback(async () => {
    if (usePhotoStore.getState().status === 'capturing') return;
    await takePhoto(format, t('world.attribution'));
    const result = usePhotoStore.getState();
    setToast(
      t(result.error === 'full' ? 'photo.full' : result.error ? 'photo.failed' : 'photo.saved') +
        (!result.error && !result.persisted ? ` · ${t('photo.temporary')}` : ''),
    );
  }, [setToast]);
  useEffect(() => {
    // Recheck on idle as well as new requests so a busy manual capture cannot lose a group shot.
    const unsubscribe = usePhotoStore.subscribe(() => {
      if (takeGroupCapture()) void capture();
    });
    return () => {
      unsubscribe();
      // Leaving photo mode must not replay a queued shot when the panel opens again.
      cancelGroupCapture();
    };
  }, [capture]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      // Chat typing must reach React even before this album's capture-phase trap.
      if (
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.closest('input, textarea, select'))
      )
        return;
      if (open) {
        if (event.code === 'Tab') {
          event.preventDefault();
          event.stopImmediatePropagation();
          const items = Array.from(
            dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]') ?? [],
          );
          const index = items.indexOf(document.activeElement as HTMLElement);
          const next =
            index < 0 ? (event.shiftKey ? items.length - 1 : 0) : index + (event.shiftKey ? -1 : 1);
          items[(next + items.length) % items.length]?.focus();
        } else if (/^(Escape|Key[PWASDQE]|Digit\d|Space|Enter|Arrow\w+)$/.test(event.code)) {
          event.stopImmediatePropagation();
          if (event.code === 'Escape') {
            event.preventDefault();
            setOpen(false);
          } else if (event.code !== 'Enter' && event.code !== 'Space') event.preventDefault();
        }
        return;
      }
      if (!useGameStore.getState()?.session.photo || !['Space', 'Enter'].includes(event.code))
        return;
      if (
        event.target instanceof Element &&
        event.target.closest(
          'button, a[href], input, textarea, select, [role="button"], [contenteditable], summary',
        )
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) void capture();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [open, capture]);
  return (
    <section className="photo-mode" aria-label={t('photo.title')}>
      <div inert={open}>
        <header className="photo-heading hud-panel">
          <div>
            <h2>{t('photo.title')}</h2>
            <p>{t('photo.controls').replace('{n}', String(photoOptions.poses.length))}</p>
          </div>
          <button className="poi-button" onClick={() => session?.exitPhoto()}>
            {t('photo.exit')}
          </button>
        </header>
        <div
          aria-hidden="true"
          className={`photo-frame photo-frame-${frame?.style ?? 'none'}`}
          style={{ borderColor: frame?.paper, color: frame?.ink }}
        />
        <div className="photo-bottom">
          <div className="photo-options hud-panel">
            {(
              [
                {
                  key: 'photo.poses',
                  items: photoOptions.poses,
                  value: poseId,
                  select: (id: string) => session?.setPhotoPose(id),
                },
                {
                  key: 'photo.filters',
                  items: photoOptions.filters,
                  value: filterId,
                  select: setPhotoFilter,
                },
                {
                  key: 'photo.frames',
                  items: frames,
                  value: frameId,
                  select: setPhotoFrame,
                },
              ] as const
            ).map((group) => (
              <div
                className="photo-option-row"
                key={group.key}
                role="group"
                aria-label={t(group.key)}
              >
                <strong>{t(group.key)}</strong>
                <div className="photo-chips">
                  {group.items.map((item, index) => (
                    <button
                      key={item.id}
                      disabled={group.key === 'photo.poses' && poseLocked}
                      aria-pressed={group.value === item.id}
                      onClick={() => group.select(item.id)}
                    >
                      {group.key === 'photo.poses' && (
                        <>
                          <kbd>{index + 1}</kbd>{' '}
                        </>
                      )}
                      {t(names[item.id]!)}
                    </button>
                  ))}
                </div>
                {group.key === 'photo.poses' && poseLocked && (
                  <p className="photo-pose-hint">{t('groupPhoto.poseLocked')}</p>
                )}
              </div>
            ))}
          </div>
          <div className="photo-actions">
            <span className="photo-caption">{t('photo.keepsake')}</span>
            <button
              className="photo-shutter"
              aria-label={t('photo.capture')}
              disabled={status === 'capturing'}
              onClick={() => void capture()}
            >
              <span aria-hidden="true">📸</span>
            </button>
            <button
              ref={albumButton}
              className="poi-button hud-panel"
              onClick={() => setOpen(true)}
            >
              {t('photo.album')} <span data-testid="photo-count">{album.length}</span>
            </button>
          </div>
        </div>
      </div>
      {status === 'capturing' && <div className="photo-flash" aria-hidden="true" />}
      {toast && (
        <p className="photo-toast hud-panel" role="status">
          {toast}
        </p>
      )}
      {open && (
        <div className="poi-backdrop photo-backdrop">
          <div
            ref={dialog}
            className="hud-panel photo-album"
            role="dialog"
            aria-modal="true"
            aria-labelledby="photo-album-title"
          >
            <div className="poi-heading">
              <div>
                <h2 id="photo-album-title">
                  {t('photo.album')} · {album.length}
                </h2>
                <small>{t('photo.albumHint')}</small>
              </div>
              <button className="poi-button" onClick={() => setOpen(false)}>
                {t('poi.close')}
              </button>
            </div>
            {!album.length ? (
              <p className="photo-empty">{t('photo.empty')}</p>
            ) : (
              <div className="photo-grid">
                {album.map((photo) => (
                  <AlbumImage
                    key={photo.meta.id}
                    photo={photo}
                    large={selected === photo.meta.id}
                    onSelect={() =>
                      setSelected(selected === photo.meta.id ? undefined : photo.meta.id)
                    }
                    onDeleteFailed={() => setToast(t('photo.deleteFailed'))}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
