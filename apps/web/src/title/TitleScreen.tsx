import { useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { SEASON_IDS, timeOfDay, type SaveGame } from '@phuot/shared';
import { t } from '../i18n';
import { setLocale, useLocale } from '../i18n/locale-store';
import { clearSave } from '../lib/save-storage';
import { BrocadeStrip } from '../ui/BrocadeStrip';
import { Button } from '../ui/Button';
import { sceneMood, scenePalette } from './scene-palette';
import { SeasonIcon } from './season-icons';
import { TitleScene } from './TitleScene';
import { refreshTrips, titleScene, useTitleStore, type TitleAction } from './title-store';
import './title.css';

// Thanh giờ của bản vẽ: 5 giờ sáng tới 9 giờ tối, mỗi nấc 6 phút.
const FIRST_MIN = 5 * 60;
const LAST_MIN = 21 * 60;
const STEP_MIN = 6;

const clockText = (clockMin: number) => {
  const { hour, minute } = timeOfDay(clockMin);
  return `${hour}:${String(minute).padStart(2, '0')}`;
};

function tripText(save: SaveGame) {
  const { day, hour, minute } = timeOfDay(save.sim.clockMin);
  const time = t('prep.savedTime')
    .replace('{day}', String(day + 1))
    .replace('{hour}', String(hour).padStart(2, '0'))
    .replace('{minute}', String(minute).padStart(2, '0'));
  const km = (save.ride.distM / 1000).toFixed(1);
  return `${t('world.km')} ${km} · ${time} · ${t(`prep.${save.difficultyId}`)}`;
}

/** Nút đang tắt không nhận được tiêu điểm nên lấy nút đầu tiên còn bấm được. */
function focusFirst(...buttons: RefObject<HTMLButtonElement | null>[]) {
  buttons
    .map((button) => button.current)
    .find((button) => button && !button.disabled)
    ?.focus({ preventScroll: true });
}

/** Lần bấm thứ hai của một cú bấm đúp là nhắm vào nút cũ, không phải nút vừa hiện ra dưới tay. */
const single = (run: () => void) => (event: MouseEvent) => {
  if (event.detail <= 1) run();
};

export function TitleScreen() {
  const locale = useLocale();
  const state = useTitleStore();
  const {
    save,
    tripKey,
    groupCode,
    action,
    plan,
    friends,
    passportOpen,
    journalOpen,
    archivedTrips,
    resumeUnavailable,
  } = state;
  const { failed, attached } = state;
  const { seasonId, clockMin } = titleScene(state);
  // Nhớ đúng chuyến mà câu hỏi xoá nói tới: tab khác đổi chuyến thì câu hỏi tự hết hiệu lực.
  const [asked, setAsked] = useState<string | null>(null);
  // Tiêu điểm đặt sẵn lúc mở màn không cần viền; viền hiện ra ngay khi người chơi dùng bàn phím.
  const [quiet, setQuiet] = useState(true);
  const mainButton = useRef<HTMLButtonElement>(null);
  const inviteButton = useRef<HTMLButtonElement>(null);
  const passportButton = useRef<HTMLButtonElement>(null);
  const journalButton = useRef<HTMLButtonElement>(null);
  const newTripButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const hasTrip = tripKey !== null;
  const confirming = hasTrip && asked === tripKey;
  // Phần tải sau đã hỏng và bị gỡ: những nút cần nó sẽ không bao giờ có ai làm.
  const dead = failed && !attached;
  useEffect(() => {
    if (passportOpen || journalOpen) return;
    const { focus } = useTitleStore.getState();
    const target = confirming
      ? cancelButton
      : focus === 'invite'
        ? inviteButton
        : focus === 'journal'
          ? journalButton
          : focus === 'passport'
            ? passportButton
            : focus === 'newTrip'
              ? newTripButton
              : mainButton;
    focusFirst(target, mainButton, newTripButton);
  }, [passportOpen, journalOpen, confirming, hasTrip, resumeUnavailable]);
  useEffect(() => {
    // Nút vừa bấm bị tắt thì trình duyệt thả tiêu điểm; người dùng bàn phím không được mất chỗ đứng.
    const held = document.activeElement;
    if (friends === false && (held === document.body || held === inviteButton.current))
      focusFirst(mainButton, newTripButton);
  }, [friends]);
  useEffect(() => {
    window.addEventListener('storage', refreshTrips);
    return () => window.removeEventListener('storage', refreshTrips);
  }, []);

  const ask = (next: TitleAction) =>
    useTitleStore.setState({
      action: next,
      focus: 'main',
      passportOpen: false,
      journalOpen: false,
    });
  const eraseTrip = () => {
    refreshTrips();
    setAsked(null);
    // Chuyến trên máy không còn là chuyến vừa hỏi: giữ nguyên, màn hình đã hiện chuyến mới.
    if (useTitleStore.getState().tripKey !== asked) return;
    clearSave();
    refreshTrips();
    useTitleStore.setState({ action: null, focus: 'main' });
  };
  const hour = clockMin / 60;
  const mood = t(`title.mood.${sceneMood(hour)}`);
  // Đã bấm mà phần 3D chưa tới: giữ lời hứa và nói rõ là đang chờ.
  const waiting = !failed && (action !== null || ((passportOpen || journalOpen) && !attached));

  return (
    <section
      className="title-screen"
      data-testid="title-screen"
      data-day={scenePalette(hour, seasonId).day || undefined}
      data-quiet={quiet || undefined}
      aria-labelledby="title-name"
      inert={(passportOpen || journalOpen) && attached}
      onKeyDown={(event) => {
        setQuiet(false);
        // Giữ Enter sinh ra một loạt lần bấm, trôi qua cả câu hỏi vừa hiện.
        if (event.key === 'Enter' && event.repeat) event.preventDefault();
      }}
    >
      <div className="title-view">
        <TitleScene hour={hour} seasonId={seasonId} />
        <div className="title-main">
          <h1 id="title-name">{t('app.title')}</h1>
          <p className="title-tagline">{t('title.tagline')}</p>
          <div className="title-start">
            <Button
              ref={mainButton}
              variant="primary"
              aria-busy={action === 'go' || action === 'resume'}
              disabled={resumeUnavailable}
              onClick={() => ask(hasTrip ? 'resume' : 'go')}
            >
              <svg className="title-play" aria-hidden="true" viewBox="0 0 26 26">
                <path d="M5 3l17 10L5 23z" />
              </svg>
              {t(hasTrip ? 'title.resume' : 'title.go')}
            </Button>
            {waiting && (
              <p className="title-note" role="status">
                {t('title.loading')}
              </p>
            )}
            {(failed || resumeUnavailable) && (
              <div className="title-note" role="alert">
                <p>{t(failed ? 'title.failed' : 'prep.resumeUnavailable')}</p>
                {failed && (
                  <button
                    type="button"
                    className="title-link"
                    onClick={() => window.location.reload()}
                  >
                    {t('title.retry')}
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="title-row">
            <Button
              ref={inviteButton}
              disabled={friends === false || dead}
              onClick={() => ask('lobby')}
            >
              {t('title.invite')}
            </Button>
            <Button
              ref={passportButton}
              disabled={dead}
              // Mở hộ chiếu là đổi ý: việc bấm trước đó không được đóng hộ chiếu giữa chừng.
              onClick={() =>
                useTitleStore.setState({ passportOpen: true, journalOpen: false, action: null })
              }
            >
              {t('title.passport')}
            </Button>
            {groupCode && friends !== false && (
              <Button onClick={() => ask('prepare')}>
                {t('group.rejoinTitle').replace('{code}', groupCode)}
              </Button>
            )}
          </div>
          {/* Khác key để nút của câu hỏi là nút mới, không thừa hưởng cú bấm của nút cũ. */}
          {confirming ? (
            <div key="question" className="title-plan">
              <p className="title-trip">{t('prep.eraseTrip')}</p>
              <button
                ref={cancelButton}
                type="button"
                className="title-link title-cancel"
                onClick={single(() => {
                  useTitleStore.setState({ focus: 'newTrip' });
                  setAsked(null);
                })}
              >
                {t('prep.cancelNew')}
              </button>
              <button type="button" className="title-link" onClick={single(eraseTrip)}>
                {t('prep.confirmNew')}
              </button>
            </div>
          ) : (
            <div key="trip" className="title-plan">
              {save && <p className="title-trip">{tripText(save)}</p>}
              {hasTrip && (
                <button
                  ref={newTripButton}
                  type="button"
                  className="title-link"
                  onClick={() => setAsked(tripKey)}
                >
                  {t('prep.newTrip')}
                </button>
              )}
              <button type="button" className="title-link" onClick={() => ask('prepare')}>
                {t('title.prepare')}
              </button>
              {archivedTrips.length > 0 && (
                <button
                  ref={journalButton}
                  type="button"
                  className="title-link title-journal"
                  disabled={dead}
                  onClick={() =>
                    useTitleStore.setState({ journalOpen: true, passportOpen: false, action: null })
                  }
                >
                  {t('journal.reopen')}
                </button>
              )}
              {!hasTrip && plan && (
                <p>{`${t(`prep.${plan.difficultyId}`)} · ${t(`prep.${plan.bikeId}`)}`}</p>
              )}
            </div>
          )}
          {friends === false && !failed && <p className="title-note">{t('group.unavailable')}</p>}
        </div>
      </div>
      <BrocadeStrip />
      <div className="title-bar">
        {save ? (
          <p className="title-season title-season-saved">
            <SeasonIcon id={seasonId} />
            <span>{t(`title.season.${seasonId}`)}</span>
          </p>
        ) : (
          <div className="title-seasons" role="group" aria-label={t('title.seasonGroup')}>
            {SEASON_IDS.map((id) => (
              <button
                key={id}
                type="button"
                className="title-season"
                aria-pressed={id === seasonId}
                onClick={() => useTitleStore.setState({ seasonId: id })}
              >
                <SeasonIcon id={id} />
                <span>{t(`title.season.${id}`)}</span>
              </button>
            ))}
          </div>
        )}
        <div className="title-time">
          <p aria-hidden={!save || undefined}>
            <strong>{clockText(clockMin)}</strong>
            {mood}
          </p>
          {!save && (
            <input
              type="range"
              min={FIRST_MIN}
              max={LAST_MIN}
              step={STEP_MIN}
              value={clockMin}
              aria-label={t('title.hour')}
              aria-valuetext={`${clockText(clockMin)}, ${mood}`}
              onChange={(event) => useTitleStore.setState({ clockMin: Number(event.target.value) })}
            />
          )}
        </div>
      </div>
      <div className="title-locale" role="group" aria-label={t('locale.label')}>
        {(['vi', 'en'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-label={t(`locale.${value}Label`)}
            aria-pressed={locale === value}
            onClick={() => setLocale(value)}
          >
            {t(`locale.${value}`)}
          </button>
        ))}
      </div>
    </section>
  );
}
