import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { savePictureFile, sharePictureFile } from './share-file';

export type PreparedPicture = { file: File; photoFallback: boolean };

export function SharePicture({
  mode,
  picture,
  failed,
  onRetry,
  onClose,
  returnFocus,
}: {
  mode: 'save' | 'share';
  picture?: PreparedPicture;
  failed: boolean;
  onRetry: () => void;
  onClose: () => void;
  returnFocus: HTMLButtonElement;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const preview = useRef<HTMLImageElement>(null);
  const lock = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!picture) return;
    const objectUrl = URL.createObjectURL(picture.file);
    if (preview.current) preview.current.src = objectUrl;
    return () => URL.revokeObjectURL(objectUrl);
  }, [picture]);
  useEffect(() => {
    primary.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      event.stopImmediatePropagation();
      if (event.type === 'keyup') return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
      if (event.key === 'Tab') {
        event.preventDefault();
        const buttons = Array.from(
          dialog.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
        );
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[(index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
      }
    };
    const keepFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !dialog.current?.contains(event.target))
        primary.current?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', key, true);
    document.addEventListener('focusin', keepFocus);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('keyup', key, true);
      document.removeEventListener('focusin', keepFocus);
      clearTimeout(timer.current);
      returnFocus.focus({ preventScroll: true });
    };
  }, [onClose, returnFocus]);

  const action = () => {
    if (lock.current) return;
    if (failed) {
      onRetry();
      return;
    }
    if (!picture) return;
    lock.current = true;
    setBusy(true);
    setError(false);
    if (mode === 'share' && !fallback) {
      // No await or new encoding before the native share invocation.
      void sharePictureFile(picture.file, 'Phượt Chibi')
        .then((result) => {
          if (result === 'unsupported') {
            setFallback(true);
            setError(true);
          }
        })
        .catch(() => {
          setFallback(true);
          setError(true);
        })
        .finally(() => {
          lock.current = false;
          setBusy(false);
        });
    } else {
      try {
        savePictureFile(picture.file);
        setSaved(true);
      } catch {
        setError(true);
      }
      timer.current = setTimeout(() => {
        lock.current = false;
        setBusy(false);
      }, 1000);
    }
  };
  return (
    <div className="journal-share-backdrop">
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="journal-share-title"
        aria-describedby="journal-share-status"
        className="journal-share-dialog"
        data-journal-share
      >
        <h2 id="journal-share-title" className="journal-sr-only">
          {t('journal.pictureTitle')}
        </h2>
        <div className="journal-share-preview" aria-busy={!picture && !failed}>
          {picture ? (
            <img ref={preview} alt={t('journal.pictureAlt')} />
          ) : (
            <p role={failed ? 'alert' : 'status'}>
              {t(failed ? 'journal.pictureError' : 'journal.pictureLoading')}
            </p>
          )}
        </div>
        <div className="journal-share-actions">
          <button
            ref={primary}
            type="button"
            className="journal-restart"
            aria-disabled={busy || (!picture && !failed)}
            onClick={action}
          >
            {t(
              failed
                ? 'journal.pictureRetry'
                : mode === 'share' && !fallback
                  ? 'journal.sendFriend'
                  : 'journal.saveDevice',
            )}
          </button>
          <button type="button" className="journal-share-secondary" onClick={onClose}>
            {t('journal.close')}
          </button>
          {picture?.photoFallback && (
            <button
              type="button"
              className="journal-share-secondary"
              onClick={() => {
                primary.current?.focus();
                onRetry();
              }}
            >
              {t('journal.pictureRetry')}
            </button>
          )}
          <p id="journal-share-status" role={error ? 'alert' : 'status'}>
            {error
              ? t(fallback ? 'journal.shareError' : 'journal.saveError')
              : picture?.photoFallback
                ? t('journal.photoFallback')
                : saved
                  ? t('journal.pictureSaved')
                  : ''}
          </p>
        </div>
      </div>
    </div>
  );
}
