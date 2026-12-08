import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { MusicTrackSchema, type MusicTrack } from '@phuot/shared';
import { musicPlayer } from '../audio/music-player';
import { MusicSourceError, searchJamendo, searchRadio } from '../audio/music-sources';
import { t } from '../i18n';
import { useLocale } from '../i18n/locale-store';

type Tab = 'jamendo' | 'radio' | 'file';
const tabs: Tab[] = ['jamendo', 'radio', 'file'];

function NowPlaying({ compact = false }: { compact?: boolean }) {
  const { track, status, error, volume, index, queue } = useSyncExternalStore(
    musicPlayer.subscribe,
    musicPlayer.getSnapshot,
  );
  if (!track) return null;
  const parsed = MusicTrackSchema.safeParse(track);
  const license = parsed.success ? parsed.data.licenseUrl : undefined;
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
        {track.source === 'jamendo' && (
          <small>
            {t('music.credit').replace('{artist}', () => track.artist ?? '')}
            {license && (
              <a href={license} target="_blank" rel="noopener noreferrer">
                {t('music.license')}
              </a>
            )}
          </small>
        )}
        {error && (
          <small role="status">{t(error === 'blocked' ? 'music.blocked' : 'music.media')}</small>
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
        {!compact && track.source !== 'radio' && (
          <button
            className="poi-button"
            aria-label={t('music.next')}
            disabled={index + 1 >= queue.length}
            onClick={() => void musicPlayer.next()}
          >
            {t('music.nextIcon')}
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
  const [tab, setTab] = useState<Tab>('jamendo');
  const [query, setQuery] = useState('');
  const [request, setRequest] = useState({ tab: 'jamendo' as Tab, query: '', serial: 0 });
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
    if (request.tab === 'file') return;
    const controller = new AbortController();
    const search = request.tab === 'jamendo' ? searchJamendo : searchRadio;
    void search(request.query, { signal: controller.signal }).then(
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
  const search = (nextTab = tab, nextQuery = query) => {
    setTracks([]);
    setError(undefined);
    setLoading(true);
    setRequest((old) => ({ tab: nextTab, query: nextQuery, serial: old.serial + 1 }));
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
          dialog.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input, a[href], [role="tab"][tabindex="0"]',
          ) ?? [],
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
  const select = (next: Tab) => {
    setTab(next);
    setQuery('');
    search(next, '');
  };
  return (
    <div className="poi-backdrop music-backdrop">
      <div
        ref={dialog}
        tabIndex={-1}
        className="hud-panel music-panel"
        role="dialog"
        aria-modal="true"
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
          {tabs.map((item, index) => (
            <button
              key={item}
              id={`music-tab-${item}`}
              role="tab"
              aria-selected={tab === item}
              aria-controls={`music-page-${item}`}
              tabIndex={tab === item ? 0 : -1}
              className="poi-button"
              onClick={() => select(item)}
              onKeyDown={(event) => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const next =
                  tabs[
                    event.key === 'Home'
                      ? 0
                      : event.key === 'End'
                        ? 2
                        : (index + (event.key === 'ArrowRight' ? 1 : 2)) % 3
                  ]!;
                select(next);
                document.getElementById(`music-tab-${next}`)?.focus();
              }}
            >
              {t(`music.${item}`)}
            </button>
          ))}
        </div>
        <section
          role="tabpanel"
          id={`music-page-${tab}`}
          aria-labelledby={`music-tab-${tab}`}
          className="music-body"
        >
          {tab === 'file' ? (
            <div className="music-file">
              <p>{t('music.private')}</p>
              <label className="poi-button">
                {t('music.choose')}
                <input
                  type="file"
                  accept="audio/*"
                  aria-label={t('music.choose')}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void musicPlayer.playFile(file);
                    event.target.value = '';
                  }}
                />
              </label>
            </div>
          ) : (
            <>
              <form
                className="music-search"
                onSubmit={(event) => {
                  event.preventDefault();
                  search();
                }}
              >
                <input
                  aria-label={t(tab === 'radio' ? 'music.stationSearch' : 'music.songSearch')}
                  placeholder={t(tab === 'radio' ? 'music.stationSearch' : 'music.songSearch')}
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
                {error && error !== 'notConfigured' && (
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
            </>
          )}
        </section>
        <NowPlaying />
      </div>
    </div>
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
  if (!visible) return null;
  return (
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
  );
}
