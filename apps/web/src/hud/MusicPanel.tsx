import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { MusicTrack } from '@phuot/shared';
import { musicPlayer } from '../audio/music-player';
import { MusicSourceError, searchRadio } from '../audio/music-sources';
import { t } from '../i18n';
import { useLocale } from '../i18n/locale-store';

function NowPlaying({ compact = false }: { compact?: boolean }) {
  const { track, status, error, volume } = useSyncExternalStore(
    musicPlayer.subscribe,
    musicPlayer.getSnapshot,
  );
  if (!track) return null;
  return (
    <section
      className={`music-playing hud-panel${compact ? ' music-playing-compact' : ''}`}
      aria-label={t('music.now')}
      data-testid="music-playing"
    >
      <div className="music-track">
        <small>{t('music.now')}</small>
        <strong title={track.title}>
          {track.title}
          {track.artist ? ` — ${track.artist}` : ''}
        </strong>
        {error && (
          <small role="status">
            {t(
              error === 'blocked' && track.source === 'youtube'
                ? 'music.youtubeBlocked'
                : `music.${error}`,
            )}
          </small>
        )}
      </div>
      <div className="music-controls">
        <button
          className="poi-button"
          aria-label={t(status === 'playing' ? 'music.pause' : 'music.play')}
          onClick={() => (status === 'playing' ? musicPlayer.pause() : void musicPlayer.resume())}
        >
          {t(status === 'playing' ? 'music.pauseIcon' : 'music.playIcon')}
        </button>
        {track.source === 'youtube' && track.playlistId !== undefined && (
          <button
            className="poi-button"
            aria-label={t('music.next')}
            onClick={() => void musicPlayer.next()}
          >
            {t('music.next')}
          </button>
        )}
        {!compact && (
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={volume}
            aria-label={t('music.volume')}
            onChange={(event) => musicPlayer.setVolume(Number(event.target.value))}
          />
        )}
      </div>
    </section>
  );
}

function Library({ close }: { close: () => void }) {
  const [source, setSource] = useState<'radio' | 'youtube'>('radio');
  const [link, setLink] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [query, setQuery] = useState('');
  const [request, setRequest] = useState({ query: '', serial: 0 });
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<MusicSourceError['kind']>();
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    for (const code of [
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
    ])
      window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    dialog.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void searchRadio(request.query, { signal: controller.signal }).then(
      (result) => {
        if (!controller.signal.aborted) {
          setTracks(result);
          setLoading(false);
        }
      },
      (reason: unknown) => {
        if (!controller.signal.aborted) {
          setError(reason instanceof MusicSourceError ? reason.kind : 'network');
          setLoading(false);
        }
      },
    );
    return () => controller.abort();
  }, [request]);
  const search = () => {
    setTracks([]);
    setError(undefined);
    setLoading(true);
    setRequest((old) => ({ query, serial: old.serial + 1 }));
  };
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.code === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
      } else if (event.code === 'Tab') {
        event.preventDefault();
        event.stopImmediatePropagation();
        const controls = Array.from(
          document.querySelectorAll<HTMLElement>(
            '.music-panel button:not(:disabled), .music-panel input, .youtube-frame:not([hidden]) button, .youtube-frame:not([hidden]) iframe',
          ),
        ).filter((element) => element.tabIndex >= 0);
        const index = controls.indexOf(document.activeElement as HTMLElement);
        const next =
          index < 0
            ? event.shiftKey
              ? controls.length - 1
              : 0
            : (index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
        controls[next]?.focus();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [close]);
  return (
    <div className="poi-backdrop music-backdrop">
      <div
        ref={dialog}
        tabIndex={-1}
        className="hud-panel music-panel"
        role="dialog"
        aria-modal="false"
        aria-labelledby="music-title"
        onKeyDown={(event) => event.stopPropagation()}
      >
        <header className="poi-heading">
          <h2 id="music-title">{t('music.title')}</h2>
          <button className="poi-button" onClick={close}>
            {t('poi.close')}
          </button>
        </header>
        <div role="tablist" aria-label={t('music.sources')} className="music-tabs">
          {(['radio', 'youtube'] as const).map((tab) => (
            <button
              key={tab}
              id={`music-tab-${tab}`}
              role="tab"
              aria-selected={source === tab}
              aria-controls={`music-page-${tab}`}
              tabIndex={source === tab ? 0 : -1}
              className="poi-button"
              onClick={() => setSource(tab)}
              onKeyDown={(event) => {
                if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
                  event.preventDefault();
                  const next =
                    event.key === 'Home'
                      ? 'radio'
                      : event.key === 'End'
                        ? 'youtube'
                        : source === 'radio'
                          ? 'youtube'
                          : 'radio';
                  setSource(next);
                  document.getElementById(`music-tab-${next}`)?.focus();
                }
              }}
            >
              {t(`music.${tab}`)}
            </button>
          ))}
        </div>
        {source === 'youtube' ? (
          <section
            role="tabpanel"
            id="music-page-youtube"
            aria-labelledby="music-tab-youtube"
            className="music-body"
          >
            <p>{t('music.youtubeHint')}</p>
            <form
              className="music-search"
              onSubmit={(event) => {
                event.preventDefault();
                setInvalid(!musicPlayer.playYouTubeLink(link));
              }}
            >
              <input
                aria-label={t('music.youtubeHint')}
                value={link}
                aria-invalid={invalid}
                aria-describedby={invalid ? 'music-link-error' : undefined}
                onChange={(event) => {
                  setLink(event.target.value);
                  setInvalid(false);
                }}
              />
              <button className="poi-button" type="submit">
                {t('music.play')}
              </button>
            </form>
            {invalid && (
              <p id="music-link-error" role="alert">
                {t('music.invalidLink')}
              </p>
            )}
          </section>
        ) : (
          <section
            role="tabpanel"
            id="music-page-radio"
            aria-labelledby="music-tab-radio"
            className="music-body"
          >
            <form
              className="music-search"
              onSubmit={(event) => {
                event.preventDefault();
                search();
              }}
            >
              <input
                aria-label={t('music.stationSearch')}
                placeholder={t('music.stationSearch')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <button className="poi-button" type="submit">
                {t('music.search')}
              </button>
            </form>
            <div role="status" className="music-message">
              {loading
                ? t('music.loading')
                : error
                  ? t(`music.${error}`)
                  : !tracks.length
                    ? t('music.empty')
                    : ''}
              {error && (
                <button className="poi-button" onClick={() => search()}>
                  {t('music.retry')}
                </button>
              )}
            </div>
            <ul className="music-results">
              {tracks.map((track, index) => (
                <li key={track.id}>
                  <button
                    className="poi-button"
                    onClick={() => void musicPlayer.playQueue(tracks, index)}
                  >
                    {track.title}
                    {track.artist ? ` — ${track.artist}` : ''}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <NowPlaying />
      </div>
    </div>
  );
}

const attachYouTubeHost = (host: HTMLDivElement | null) => musicPlayer.attachYouTubeHost(host);

function YouTubeFrame() {
  const { track, error } = useSyncExternalStore(musicPlayer.subscribe, musicPlayer.getSnapshot);
  return (
    <section
      className="hud-panel youtube-frame"
      hidden={track?.source !== 'youtube'}
      aria-label={t('music.youtube')}
    >
      <header>
        <small>{t('music.youtube')}</small>
        <button
          className="poi-button"
          aria-label={t('music.stop')}
          onClick={() => musicPlayer.stop()}
        >
          {t('music.closeIcon')}
        </button>
      </header>
      <div className="youtube-host" ref={attachYouTubeHost} />
      {error && (
        <p role="status">{t(error === 'blocked' ? 'music.youtubeBlocked' : `music.${error}`)}</p>
      )}
    </section>
  );
}

export function MusicPanel({ visible }: { visible: boolean }) {
  useLocale();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        !visible ||
        event.repeat ||
        event.code !== 'KeyM' ||
        (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest('input, textarea, select')))
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setOpen((value) => !value);
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [visible]);

  return (
    <>
      <YouTubeFrame />
      {visible && (
        <>
          <button
            className="hud-panel poi-button music-entry"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {t('music.entry')}
          </button>
          {!open && <NowPlaying compact />}
          {open && <Library close={() => setOpen(false)} />}
        </>
      )}
    </>
  );
}
