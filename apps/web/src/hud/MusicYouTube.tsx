import { useState, useSyncExternalStore, type ButtonHTMLAttributes } from 'react';
import { DAILY_SEARCH_LIMIT, MAX_QUEUE, parseYouTubeLink } from '@phuot/shared';
import { musicPlayer } from '../audio/music-player';
import { youtubeSearch } from '../audio/youtube-search-store';
import { t, type MessageKey } from '../i18n';

const paths = {
  search: 'M21 21l-5-5 M18 10a8 8 0 1 1-16 0a8 8 0 0 1 16 0',
  pause: 'M8 4v16 M16 4v16',
  play: 'M8 4l12 8-12 8Z',
  next: 'M4 4l12 8-12 8Z M20 4v16',
  add: 'M12 4v16 M4 12h16',
  close: 'M6 6l12 12 M6 18L18 6',
  up: 'M12 20V4 M5 11l7-7 7 7',
  down: 'M12 4v16 M5 13l7 7 7-7',
  repeat: 'M4 8h16l-4-4 M20 8v4 M20 16H4l4 4 M4 16v-4',
  shuffle: 'M3 5h3l12 14h3 M17 15l4 4-4 3 M3 19h3l4-5 M14 10l4-5h3 M17 2l4 3-4 4',
  retry: 'M20 10a8 8 0 1 0 0 5 M20 3v7h-7',
};

export function MusicIconButton({
  icon,
  label,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: keyof typeof paths; label: MessageKey }) {
  const [position, setPosition] = useState({ right: 8, bottom: 8 });
  const positionTooltip = (button: HTMLButtonElement) => {
    const rect = button.getBoundingClientRect();
    // Fixed positioning escapes the scrolling queue; clamp to the viewport edge.
    setPosition({
      right: Math.max(8, Math.min(window.innerWidth - 228, window.innerWidth - rect.right)),
      bottom: window.innerHeight - rect.top + 4,
    });
  };
  return (
    <button
      {...props}
      className="music-icon"
      aria-label={t(label)}
      onMouseEnter={(event) => positionTooltip(event.currentTarget)}
      onFocus={(event) => positionTooltip(event.currentTarget)}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={paths[icon]} />
      </svg>
      <span role="tooltip" className="music-tooltip" style={position}>
        {t(label)}
      </span>
    </button>
  );
}

export function MusicYouTube() {
  const { playlist, track } = useSyncExternalStore(musicPlayer.subscribe, musicPlayer.getSnapshot);
  const search = useSyncExternalStore(youtubeSearch.subscribe, youtubeSearch.getSnapshot);
  const [text, setText] = useState('');
  const [error, setError] = useState<MessageKey>();
  const [drag, setDrag] = useState<number | null>(null);
  const [drop, setDrop] = useState<number | null>(null);
  const submit = () => {
    setError(undefined);
    if (parseYouTubeLink(text)) {
      if (!musicPlayer.addYouTubeLink(text, { play: true })) setError('music.queueFull');
    } else if (/^https?:\/\/|youtube\.com|youtu\.be|youtube-nocookie\.com/i.test(text.trim())) {
      setError('music.invalidLink');
    } else void youtubeSearch.search(text);
  };
  const retry = ['upstream', 'network', 'timeout', 'unauthorized'].includes(search.reason ?? '');
  const reason: MessageKey =
    search.reason === 'rateLimited'
      ? 'music.searchLimit'
      : search.reason === 'quota'
        ? 'music.searchQuota'
        : search.reason === 'badQuery'
          ? 'music.searchQuery'
          : retry
            ? 'music.searchConnection'
            : 'music.searchDisabled';
  return (
    <section
      role="tabpanel"
      id="music-page-youtube"
      aria-labelledby="music-tab-youtube"
      className="music-youtube"
    >
      <form
        className="music-search"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <input
          aria-label={t('music.youtubeHint')}
          placeholder={t('music.youtubeSearch')}
          value={text}
          aria-invalid={!!error}
          aria-describedby={error ? 'music-link-error' : undefined}
          onChange={(event) => {
            setText(event.target.value);
            setError(undefined);
          }}
        />
        <MusicIconButton type="submit" icon="search" label="music.search" />
      </form>
      {error && (
        <p id="music-link-error" role="alert">
          {t(error)}
        </p>
      )}
      {search.remaining !== null && (
        <small>
          {t('music.searchRemaining')
            .replace('{n}', String(search.remaining))
            .replace('{max}', String(DAILY_SEARCH_LIMIT))}
        </small>
      )}
      {search.status !== 'idle' && (
        <div className="music-search-feedback">
          <div role="status">
            {search.status === 'loading'
              ? t('music.loading')
              : search.status === 'error'
                ? t(reason)
                : !search.results.length
                  ? t('music.empty')
                  : t('music.searchResults')}
            {search.status === 'error' && <small>{t('music.pasteInstead')}</small>}
          </div>
          {retry && search.status === 'error' && (
            <MusicIconButton
              icon="retry"
              label="music.retry"
              onClick={() => void youtubeSearch.search(search.query)}
            />
          )}
          <MusicIconButton icon="close" label="music.clearResults" onClick={youtubeSearch.clear} />
        </div>
      )}
      {!!search.results.length && (
        <ul className="music-song-list music-search-list">
          {search.results.map((result) => {
            const added = playlist.items.some((item) => item.videoId === result.videoId);
            const full = !added && playlist.items.length >= MAX_QUEUE;
            const add = (options: { next?: boolean; play?: boolean }) => {
              if (
                !musicPlayer.addYouTubeTrack(
                  {
                    source: 'youtube',
                    id: `youtube:${result.videoId}:`,
                    videoId: result.videoId,
                    title: result.title,
                    artist: result.channel,
                  },
                  options,
                )
              )
                setError('music.queueFull');
            };
            return (
              <li key={result.videoId}>
                {result.thumbnailUrl && <img src={result.thumbnailUrl} alt="" loading="lazy" />}
                <div className="music-song-name">
                  <strong>{result.title}</strong>
                  <small>
                    {result.channel}
                    {added && ` · ${t('music.added')}`}
                  </small>
                </div>
                <MusicIconButton
                  icon="play"
                  label="music.play"
                  disabled={full}
                  onClick={() => add({ play: true })}
                />
                <MusicIconButton
                  icon="next"
                  label="music.playNext"
                  disabled={full}
                  onClick={() => add({ next: true })}
                />
                <MusicIconButton
                  icon="add"
                  label="music.addLast"
                  disabled={added || full}
                  onClick={() => add({})}
                />
              </li>
            );
          })}
        </ul>
      )}
      <header className="music-queue-heading">
        <strong>{t('music.playlist')}</strong>
        <small>
          {playlist.items.length}/{MAX_QUEUE}
        </small>
        <MusicIconButton
          icon="repeat"
          label="music.repeat"
          aria-pressed={playlist.repeat}
          onClick={() => musicPlayer.setPlaylistRepeat(!playlist.repeat)}
        />
        <MusicIconButton
          icon="shuffle"
          label="music.shuffle"
          disabled={playlist.items.length < 2}
          onClick={() => musicPlayer.shufflePlaylist()}
        />
      </header>
      {!playlist.items.length ? (
        <p className="music-queue-empty">{t('music.queueEmpty')}</p>
      ) : (
        <ol className="music-song-list music-queue" aria-label={t('music.playlist')}>
          {playlist.items.map((item, index) => (
            <li
              key={item.id}
              data-track-id={item.id}
              className={
                drop === index
                  ? drag !== null && drag < index
                    ? 'music-drop-after'
                    : 'music-drop-target'
                  : ''
              }
              draggable
              onDragStart={(event) => {
                setDrag(index);
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', item.id);
              }}
              onDragOver={(event) => {
                if (drag !== null) {
                  event.preventDefault();
                  setDrop(index);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (drag !== null) musicPlayer.movePlaylistItem(drag, index);
                setDrag(null);
                setDrop(null);
              }}
              onDragEnd={() => {
                setDrag(null);
                setDrop(null);
              }}
            >
              <button
                className="music-song-name music-song-play"
                aria-current={track?.id === item.id ? 'true' : undefined}
                onClick={() => void musicPlayer.playPlaylistIndex(index)}
              >
                <small>{index + 1}</small>
                <strong>{item.title}</strong>
              </button>
              <MusicIconButton
                icon="up"
                label="music.moveUp"
                disabled={index === 0}
                onClick={() => musicPlayer.movePlaylistItem(index, index - 1)}
              />
              <MusicIconButton
                icon="down"
                label="music.moveDown"
                disabled={index === playlist.items.length - 1}
                onClick={() => musicPlayer.movePlaylistItem(index, index + 1)}
              />
              <MusicIconButton
                icon="close"
                label="music.remove"
                onClick={() => musicPlayer.removeFromPlaylist(index)}
              />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
