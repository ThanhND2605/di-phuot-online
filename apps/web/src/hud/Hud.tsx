import { HornButton } from './HornButton';
import { WaveButton } from './WaveButton';
import { QuestLogPanel } from './QuestLogPanel';
import { QuestNotice } from './QuestNotice';
import { TandemHud } from './TandemHud';
import { TouchControls } from '../ride/TouchControls';
import { useStore } from 'zustand';
import { CutsceneOverlay } from './CutsceneOverlay';
import { ChatPanel } from './ChatPanel';
import { openChat } from './chat-focus';
import { BusChoice } from './BusChoice';
import { TripSummary } from './TripSummary';
import { PhotoPanel } from './PhotoPanel';
import { GroupPhotoHud } from './GroupPhotoHud';
import { EventCard } from './EventCard';
import { setMusicOpen, useMusicOpen } from './music-open';
import { MusicPanel } from './MusicPanel';
import { HudMenu, HudPin, type HudAction } from './HudMenu';
import { useHudPins } from './hud-prefs';
import { BackpackPanel } from './BackpackPanel';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';
import { isNight, timeOfDay, weekday } from '@phuot/shared';
import { t } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { placeName } from '../i18n/place-name';
import { getChatStore, getGroupRideSync, getRoomStore } from '../net/room-client';
import type { FriendRide, RideWarning } from '../net/group-ride-sync';
import type { MessageKey } from '../i18n';
import { useGameStore } from '../state/game-store';
import { useTitleStore } from '../title/title-store';
import type { AutopilotNotice } from '../state/game-store';
import { touchInput } from '../lib/touch-input';
import { FpsMeter } from '../world/FpsMeter';
import type { WorldStats } from '../world/FpsMeter';
import { BigMap } from './BigMap';
import { MiniMap } from './MiniMap';
import { StopMenu, money } from './StopMenu';
import { hudAlertKey, resourceBarModel, resourceGaugeLevel } from './hud-status';
import type { HudResource } from './hud-status';
import './hud.css';

// Preserve the original world element for existing consumers without subscribing World.
export function SimTelemetry({
  target,
  fly,
}: {
  target: RefObject<HTMLDivElement | null>;
  fly: boolean;
}) {
  useEffect(() => {
    if (fly) return;
    const update = () => {
      const s = useGameStore.getState();
      if (!s || !target.current) return;
      Object.assign(target.current.dataset, {
        weather: s.weather.raining
          ? s.weather.fog
            ? 'rain-fog'
            : 'rain'
          : s.weather.fog
            ? 'fog'
            : 'clear',
        autopilot: s.autopilotOn ? '1' : '0',
        autopilotReason: s.autopilotOffReason ?? '',
        autopilotWaiting: s.autopilotWaiting,
        simSatiety: String(s.sim.satiety),
        simHydration: String(s.sim.hydration),
        simMoney: String(s.sim.moneyVnd),
        simFuel: s.sim.fuelL.toFixed(2),
        simStamina: s.sim.stamina.toFixed(1),
        simClock: String(Math.floor(s.sim.clockMin)),
        simClockExact: s.sim.clockMin.toFixed(3),
        simMaxSpeed: Number.isFinite(s.limits.maxSpeedKmh) ? String(s.limits.maxSpeedKmh) : 'inf',
      });
    };
    update();
    return useGameStore.subscribe(update);
  }, [target, fly]);
  return null;
}

function Clock() {
  const weather = useGameStore((s) => s?.weather);
  const status = useGameStore((s) => s?.weatherStatus);
  const kind = weather?.raining
    ? weather.fog
      ? 'rain-fog'
      : 'rain'
    : weather?.fog
      ? 'fog'
      : 'clear';
  const clock = useGameStore((s) => (s ? Math.floor(s.sim.clockMin) : undefined));
  const startWeekday = useGameStore((s) => s?.sim.startWeekday ?? 0);
  if (clock === undefined) return null;
  const { hour, minute } = timeOfDay(clock);
  const days: MessageKey[] = [
    'hud.sun',
    'hud.mon',
    'hud.tue',
    'hud.wed',
    'hud.thu',
    'hud.fri',
    'hud.sat',
  ];
  const night = isNight(clock);
  return (
    <section className="hud-clock hud-panel" aria-label={t('hud.time')}>
      <span className="hud-sun" aria-label={t(night ? 'hud.night' : 'hud.day')}>
        {night ? '☾' : '☀'}
      </span>
      <div>
        <strong data-testid="hud-clock">
          {String(hour).padStart(2, '0')}:{String(minute).padStart(2, '0')}
        </strong>
        <small>
          {t(days[weekday({ clockMin: clock, startWeekday })]!)} ·{' '}
          {t(night ? 'hud.night' : 'hud.day')}
        </small>
        <small data-testid="hud-weather">
          {weather?.raining ? '🌧' : weather?.fog ? '🌫' : '☀️'} {t(`weather.${kind}`)}
        </small>
        {status && status !== 'off' && <small role="status">{t(`weather.${status}`)}</small>}
      </div>
    </section>
  );
}

function Speed({ stats, fly }: { stats: WorldStats; fly: boolean }) {
  const speed = useGameStore((s) => Math.round(s?.speedKmh ?? 0));
  const km = useGameStore((s) => (s?.km ?? 0).toFixed(2));
  const limit = useGameStore((s) => s?.limits.maxSpeedKmh ?? Infinity);
  const autopilotOn = useGameStore((s) => s?.autopilotOn);
  const pushing = useGameStore((s) => s?.sim.fuelL === 0);
  return (
    <section className="hud-speed hud-panel" aria-label={t('hud.speed')}>
      <div className="hud-dial">
        <svg viewBox="0 0 200 130" aria-hidden="true">
          <path className="dial-track" d="M 25 110 A 78 78 0 1 1 175 110" pathLength="100" />
          <path
            className="dial-fill"
            d="M 25 110 A 78 78 0 1 1 175 110"
            pathLength="100"
            strokeDasharray={`${Math.min(speed / 100, 1) * 100} 100`}
          />
        </svg>
        <div className="hud-speed-value">
          <strong data-testid="hud-speed">{fly ? '—' : speed}</strong>
          <small>{t('ride.speedUnit')}</small>
        </div>
      </div>
      {!fly && autopilotOn && (
        <small className="hud-autopilot" data-testid="autopilot-label" role="status">
          {t('hud.autopilot.label')}
        </small>
      )}
      <div className="hud-distance">
        <span data-testid="km">{fly ? stats.km.toFixed(2) : km}</span> {t('world.km')}
      </div>
      {Number.isFinite(limit) && !fly && (
        <p className="hud-limit">
          {t(pushing ? 'hud.push' : 'hud.limit')} {limit} {t('ride.speedUnit')}
        </p>
      )}
    </section>
  );
}

function ResourceGauge({
  resource,
  icon,
  label,
}: {
  resource: HudResource;
  icon: string;
  label: MessageKey;
}) {
  const value = useGameStore((s) => s?.sim[resource]);
  const injury = useGameStore((s) => s?.sim.injury ?? 'none');
  const { max, fillPercent, capPercent, danger } = resourceBarModel(resource, value, injury);
  const level = resourceGaugeLevel(resource, value, injury);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [held, setHeld] = useState(false);
  const [touchInput, setTouchInput] = useState(false);
  const cancelHold = () => {
    clearTimeout(timer.current);
    setHeld(false);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div
      className={`hud-gauge ${resource}${danger ? ' hud-danger' : ''}`}
      role="progressbar"
      tabIndex={0}
      aria-label={t(label)}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-describedby={`gauge-tip-${resource}`}
      data-level={level}
      data-fill-percent={fillPercent}
      data-cap-percent={capPercent ?? undefined}
      data-held={held}
      data-touch={touchInput}
      onPointerEnter={(event) => setTouchInput(event.pointerType === 'touch')}
      onPointerDown={(event) => {
        if (event.pointerType !== 'touch') return;
        setTouchInput(true);
        // Prevent touch focus from bypassing the deliberate long-press delay.
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setHeld(true), 400);
      }}
      onPointerUp={cancelHold}
      onPointerCancel={cancelHold}
      onLostPointerCapture={cancelHold}
      onBlur={cancelHold}
      onContextMenu={(event) => event.preventDefault()}
    >
      <svg viewBox="0 0 56 56" aria-hidden="true">
        <circle className="gauge-track" cx="28" cy="28" r="23" />
        <circle
          className="gauge-fill"
          cx="28"
          cy="28"
          r="23"
          pathLength="100"
          strokeDasharray={`${fillPercent} 100`}
        />
        {capPercent !== null && (
          <circle
            className="gauge-cap"
            data-testid="hud-stamina-cap"
            cx="28"
            cy="28"
            r="23"
            pathLength="100"
            strokeDasharray={`${100 - capPercent} ${capPercent}`}
            strokeDashoffset={-capPercent}
          />
        )}
      </svg>
      <span className="gauge-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="gauge-tooltip" id={`gauge-tip-${resource}`} role="tooltip">
        {t(label)}{' '}
        <strong data-testid={`hud-${resource}`}>
          {value === undefined ? '—' : value.toFixed(resource === 'fuelL' ? 2 : 1)}
        </strong>{' '}
        {t(resource === 'fuelL' ? 'hud.liter' : 'hud.percent')}
      </span>
    </div>
  );
}

function InjuryBadge() {
  const injury = useGameStore((s) => s?.sim.injury ?? 'none');
  if (injury === 'none') return null;
  return (
    <div className="hud-injury" data-testid="hud-injury" role="status">
      <strong>{t(injury === 'severe' ? 'hud.injurySevere' : 'hud.injury')}</strong>
      <small>{t('hud.injuryHelp')}</small>
    </div>
  );
}

const crashFaultNames = {
  flatTyre: 'event.flat-tyre.title',
  brakeFade: 'event.brake-fade.title',
  brokenChain: 'event.broken-chain.title',
  overheat: 'event.overheat.title',
} as const;

function RescueOverlay() {
  const cutscene = useGameStore((s) => Boolean(s?.session.cutscene));
  const rescue = useGameStore((s) => s?.session.activeRescue);
  if (!rescue) return null;
  return (
    <section
      className={`rescue-overlay${cutscene ? ' rescue-overlay-compact' : ''}`}
      data-testid="rescue-overlay"
      role="status"
      aria-live="polite"
    >
      <div>
        <h2>{t('hud.rescue')}</h2>
        <p>
          {t('hud.rescueTime').replace(
            '{time}',
            t('summary.hoursMinutes')
              .replace('{h}', String(Math.floor(rescue.minutes / 60)))
              .replace('{m}', String(rescue.minutes % 60)),
          )}
        </p>
        <p>{t('hud.rescuePaid').replace('{money}', money(rescue.paidVnd))}</p>
        <p>{t('hud.rescueInjury')}</p>
      </div>
    </section>
  );
}

const autopilotReasons = {
  crash: 'hud.autopilot.crash',
  fuel: 'hud.autopilot.fuel',
  offroad: 'hud.autopilot.offroad',
  deadEnd: 'hud.autopilot.deadEnd',
} as const;

type AutopilotToast = Exclude<AutopilotNotice, null> | keyof typeof autopilotReasons;

function AutopilotNotice() {
  const locale = useLocale();
  const [toast, setToast] = useState<AutopilotToast>();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = useGameStore.subscribe((state, previous) => {
      if (
        state?.autopilotNotice === previous?.autopilotNotice &&
        state?.autopilotOffReason === previous?.autopilotOffReason
      )
        return;
      clearTimeout(timer);
      const reason = state?.autopilotOffReason;
      const next =
        state?.autopilotNotice ??
        (reason && reason in autopilotReasons
          ? (reason as keyof typeof autopilotReasons)
          : undefined);
      setToast(next);
      if (next) timer = setTimeout(() => setToast(undefined), 4000);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, []);
  // Unlike the other notices this one stays: the rider must not stand there without a word.
  const waiting = useGameStore((state) => state?.autopilotWaiting);
  if (!toast)
    return waiting ? (
      <div className="hud-toast" data-testid="autopilot-waiting">
        {t(`hud.autopilot.waiting.${waiting}`, locale)}
      </div>
    ) : null;
  let text: string;
  if (typeof toast === 'object') {
    const session = useGameStore.getState()?.session;
    const stop = (
      session?.content.network?.segments.flatMap((segment) => segment.stops) ??
      session?.route.stops ??
      []
    ).find((stop) => stop.id === toast.stopId);
    if (!stop) return null;
    text = t(touchInput() ? 'hud.autopilot.arrivedTouch' : 'hud.autopilot.arrived', locale).replace(
      '{stop}',
      () => placeName(stop, locale),
    );
  } else {
    text =
      toast === 'unavailableReal'
        ? t('hud.autopilot.unavailableReal', locale)
        : t('hud.autopilot.off', locale).replace('{reason}', t(autopilotReasons[toast], locale));
  }
  return (
    <div className="hud-toast" data-testid="autopilot-notice">
      {text}
    </div>
  );
}

function Alerts() {
  const crash = useGameStore((s) => s?.session.activeCrash);
  // Historical events survive repairs, so only current sim state can keep an alert active.
  const key = useGameStore((s) => (s ? hudAlertKey(s.sim) : undefined));
  return (
    <div className="hud-alerts" role="status" aria-live="polite">
      <AutopilotNotice />
      {crash ? (
        <div
          className="hud-toast hud-crash"
          data-testid="crash-banner"
          data-tier={crash.tier}
          data-hit={crash.hit ?? undefined}
        >
          {crash.hit && <span>{t(`hud.crash.hit.${crash.hit}`)}</span>}
          <span>{t(`hud.crash.${crash.tier}`)}</span>
          {crash.newFault && <small>{t(crashFaultNames[crash.newFault])}</small>}
        </div>
      ) : (
        key && (
          <div className="hud-toast">
            <span aria-hidden="true">⚠</span> <span>{t(key)}</span>
          </div>
        )
      )}
    </div>
  );
}

type FriendNotice = ReturnType<
  NonNullable<ReturnType<typeof getGroupRideSync>>['drainFriendEvents']
>[number] & { expiresAt: number };

function useGroupHud() {
  const [group, setGroup] = useState<{
    friends: FriendRide[];
    warnings: RideWarning[];
    events: FriendNotice[];
  }>({
    friends: [],
    warnings: [],
    events: [],
  });
  useEffect(() => {
    const room = getRoomStore();
    if (!room) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const update = () => {
      const sync = getGroupRideSync();
      const now = performance.now();
      const incoming = sync?.drainFriendEvents() ?? [];
      // Sample outside the updater: networkWarnings advances hysteresis and must run once.
      const friends = sync?.friends() ?? [];
      const warnings = sync?.networkWarnings() ?? [];
      setGroup((previous) => {
        let events = previous.events.filter((event) => event.expiresAt > now);
        // A newer activity replaces that friend's notice and starts a fresh five seconds.
        for (const event of incoming) {
          events = events.filter((notice) => notice.userId !== event.userId);
          events.push({ ...event, expiresAt: now + 5000 });
        }
        return { friends, warnings, events: events.slice(-2) };
      });
    };
    const changed = () => {
      const started = room.getState().status === 'started';
      if (started && timer === undefined) {
        // World owns tick; sample group HUD data together at 2 Hz, only during a group ride.
        update();
        timer = setInterval(update, 500);
      } else if (!started && timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
        setGroup({ friends: [], warnings: [], events: [] });
      }
    };
    const unsubscribe = room.subscribe(changed);
    changed();
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, []);
  return group;
}

function GroupLag({ warnings }: { warnings: RideWarning[] }) {
  // Subscribe even with no warnings so stationary riders see locale changes immediately.
  const locale = useLocale();
  if (warnings.length === 0) return null;
  const ordered = [...warnings].sort(
    (a, b) => Number(b.self) - Number(a.self) || b.behindM - a.behindM,
  );
  const km = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <div
      className="hud-group-lag hud-toast"
      data-testid="group-lag"
      role="status"
      aria-live="polite"
    >
      {ordered.slice(0, 2).map((warning, index) => (
        <div key={warning.userId}>
          {t(warning.self ? 'hud.groupLagSelf' : 'hud.groupLagFriend', locale)
            .replace('{km}', km.format(warning.behindM / 1000))
            .replace('{nickname}', () => warning.nickname)}
          {index === 1 && ordered.length > 2 && (
            <span>
              {' '}
              {t('hud.groupLagMore', locale).replace('{count}', String(ordered.length - 2))}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

function FriendEvents({ events }: { events: FriendNotice[] }) {
  return events.map((event) => (
    <div
      key={event.userId}
      className="hud-friend-event hud-toast"
      data-testid="friend-event"
      role="status"
      aria-live="polite"
    >
      {t(event.activity === 'crash' ? 'hud.friendCrash' : 'hud.friendRescue').replace(
        '{nickname}',
        () => event.nickname,
      )}
    </div>
  ));
}

function Vision() {
  const blur = useGameStore((s) => s?.limits.visionBlur ?? 0);
  return blur > 0 ? (
    <div
      className="hud-vision"
      aria-hidden="true"
      style={{ opacity: blur, backdropFilter: `blur(${blur * 8}px)` }}
    />
  ) : null;
}

function UpcomingPoi() {
  // Locale changes must refresh the label even when the rider is stationary.
  const locale = useLocale();
  const poi = useGameStore((s) => s?.upcomingPoi);
  const km = useGameStore((s) => s?.km ?? 0);
  const dir = useGameStore((s) => s?.dir ?? 1);
  if (!poi) return null;
  const distanceM = Math.ceil((poi.distM - km * 1000) * dir);
  const icons = { fuel: '⛽', food: '🍜', lodging: '🛏', repair: '🔧' };
  return (
    <p className="hud-upcoming hud-panel" data-testid="hud-upcoming">
      {icons[poi.kind]} {placeName(poi, locale)} · {distanceM} {t('poi.ahead')}
    </p>
  );
}

function Wallet() {
  const value = useGameStore((s) => s?.sim.moneyVnd);
  return (
    <strong data-testid="hud-money">
      {t('poi.wallet')}: {value === undefined ? '—' : money(value)}
    </strong>
  );
}

function GroupChat({
  room,
  pinHost,
}: {
  room: NonNullable<ReturnType<typeof getRoomStore>>;
  pinHost: HTMLDivElement | null;
}) {
  const started = useStore(room, (state) => state.status === 'started');
  // Keep the room's existing history across the lobby-to-ride transition.
  const chat = started ? getChatStore() : undefined;
  useEffect(() => {
    if (!chat) return;
    const key = (event: KeyboardEvent) => {
      const state = useGameStore.getState();
      if (
        event.key !== 'Enter' ||
        event.repeat ||
        event.isComposing ||
        event.defaultPrevented ||
        !state ||
        state.preparing ||
        state.menu ||
        state.event ||
        state.backpack ||
        state.session.finished ||
        state.session.photo ||
        !state.session.group ||
        room.getState().status !== 'started' ||
        document.querySelector('[role="dialog"], dialog[open]') ||
        (event.target instanceof HTMLElement &&
          (event.target.isContentEditable ||
            event.target.closest(
              'input, textarea, button, select, a[href], [role="button"], summary',
            )))
      )
        return;
      event.preventDefault();
      openChat(chat);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [chat, room]);
  return chat ? <ChatPanel store={chat} variant="hud" pinHost={pinHost} /> : null;
}

function DataCredits() {
  return (
    <div className="hud-credits">
      <span>{t('world.attribution')}</span>
      <button
        type="button"
        className="poi-button hud-credits-toggle"
        popoverTarget="hud-data-credits"
      >
        {t('credits.title')}
      </button>
      <section
        id="hud-data-credits"
        popover="auto"
        className="hud-panel hud-credits-popover"
        aria-labelledby="hud-data-credits-title"
      >
        <strong id="hud-data-credits-title">{t('credits.title')}</strong>
        <p>
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('world.attribution')}
          </a>
        </p>
        <p>
          <a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">
            {t('credits.openFreeMap')}
          </a>
          {' / '}
          <a href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer">
            {t('credits.openMapTiles')}
          </a>
        </p>
        <p>
          <a
            href="https://registry.opendata.aws/terrain-tiles/"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('credits.elevation')}
          </a>
          {'; '}
          {t('credits.usgs')}
          {'; '}
          {t('credits.noaa')}{' '}
          <a
            href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('credits.terrainSources')}
          </a>
        </p>
        <p>
          <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">
            {t('credits.weather')}
          </a>
          {' · '}
          <a
            href="https://creativecommons.org/licenses/by/4.0/"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('credits.ccBy')}
          </a>
        </p>
        <p>
          <a
            href={`${import.meta.env.BASE_URL}third-party-notices.txt`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('credits.licenses')}
          </a>
        </p>
      </section>
    </div>
  );
}

export function Hud({ stats, fly }: { stats: WorldStats; fly: boolean }) {
  useLocale();
  const pins = useHudPins();
  const [questsOpen, setQuestsOpen] = useState(false);
  const closeQuests = useCallback(() => setQuestsOpen(false), []);
  const [bigMap, setBigMap] = useState(false);
  const closeBigMap = useCallback(() => setBigMap(false), []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const current = useGameStore.getState();
      if (
        (event.code !== 'KeyN' && event.code !== 'KeyJ') ||
        event.repeat ||
        event.defaultPrevented ||
        !current ||
        current.preparing ||
        current.menu ||
        current.event ||
        current.session.paused ||
        document.querySelector('[role="dialog"], dialog[open]') ||
        (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest('input, textarea, select')))
      )
        return;
      event.preventDefault();
      if (event.code === 'KeyJ') setQuestsOpen(true);
      else setBigMap(true);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const state = useGameStore();
  const [pinHost, setPinHost] = useState<HTMLDivElement | null>(null);
  const musicOpen = useMusicOpen();
  const titleOpen = useTitleStore((title) => title.open);
  const chat =
    state?.session.group && getRoomStore()?.getState().status === 'started'
      ? getChatStore()
      : undefined;
  const unread = useSyncExternalStore(
    (listener) => chat?.subscribe(listener) ?? (() => {}),
    () => chat?.getState().unread ?? 0,
  );
  const canDrive =
    state?.session.tandemRole !== 'passenger' && state?.session.tandemRole !== 'walker';
  const actions: HudAction[] = [
    {
      id: 'map',
      icon: '🗺️',
      key: 'N',
      label: 'hud.bigMap',
      run: () => setBigMap(true),
      disabled: Boolean(state?.session.pausedExceptHudOverlay),
    },
    {
      id: 'backpack',
      icon: '🎒',
      key: 'B',
      label: 'prep.bag',
      run: () => state?.session.toggleBackpack(),
      disabled: Boolean(state?.session.pausedExceptHudOverlay && !state.backpack),
    },
    {
      id: 'photo',
      icon: '📸',
      key: 'P',
      label: 'hud.photo',
      run: () => state?.session.enterPhoto(),
      disabled: Boolean(state?.session.pausedExceptHudOverlay),
    },
    {
      id: 'music',
      icon: '🎵',
      key: 'M',
      label: 'hud.music',
      run: () => setMusicOpen(true),
    },
    ...(chat
      ? [
          {
            id: 'chat' as const,
            icon: '💬',
            key: 'Enter',
            label: 'chat.title' as const,
            run: () => openChat(chat),
            badge: unread,
          },
        ]
      : []),
    {
      id: 'autopilot',
      icon: '🛵',
      key: 'L',
      label: 'hud.autopilotAction',
      run: () => state?.session.toggleAutopilot(),
      pressed: state?.autopilotOn,
      disabled: Boolean(state?.session.pausedExceptHudOverlay),
    },
    {
      id: 'quests',
      icon: '📜',
      key: 'J',
      label: 'questUi.log',
      run: () => setQuestsOpen(true),
      badge: state?.questLog.active.length,
      disabled: Boolean(state?.session.pausedExceptHudOverlay),
    },
  ];
  const group = useGroupHud();
  const realDifficulty = useGameStore((s) => s?.difficultyId === 'real');
  const cutscene = useGameStore((s) => Boolean(s?.session.cutscene));
  const inGroup = useGameStore((s) => Boolean(s?.session.group));
  const room = inGroup && !fly ? getRoomStore() : undefined;
  const rescuing = useGameStore((s) => Boolean(s?.session.activeRescue));
  const busChoice = useGameStore((s) => Boolean(s?.session.busChoice));
  const finished = useGameStore((s) => Boolean(s?.session.finished));
  const saveFailed = useGameStore((s) => Boolean(s?.session.saveFailed));
  const photo = useGameStore((s) => Boolean(s?.session.photo));
  const canPhoto = useGameStore((s) => Boolean(s && !s.session.pausedExceptHudOverlay));
  const preparing = useGameStore((s) => s?.preparing);
  const pausedExceptMiniGame = useGameStore(
    (s) =>
      s?.session.busChoice ||
      s?.preparing ||
      s?.backpack ||
      Boolean(s?.event) ||
      Boolean(s?.session.photo) ||
      Boolean(s?.session.activeCrash) ||
      Boolean(s?.session.activeRescue),
  );
  // Settling clears the event while the result is still up, so the game gates the HUD itself.
  const miniGame = useGameStore((s) => Boolean(s?.session.miniGameOpen));
  const paused = pausedExceptMiniGame || miniGame;
  // A game opened from a stop menu lives inside StopMenu, which therefore has to stay mounted.
  const eventMiniGame = useGameStore((s) => Boolean(s?.session.miniGameOpen && !s.menu));
  return (
    <div className="hud">
      <p className="brush-hint hud-panel" role="status">
        {t('hud.denseBrush')}
      </p>
      <div hidden={photo || finished || cutscene}>
        <p className="cliff-warning hud-panel" role="status">
          {t('hud.cliffWarn')}
        </p>
        {!fly && <Vision />}
        <header className="hud-map-area">
          <h1>
            {t('app.title')} <span aria-hidden="true">✿</span>
          </h1>
          <MiniMap friends={group.friends} />
        </header>
        {!fly && (
          <>
            <Clock />
            <Alerts />
            <div className="hud-group-notices">
              <GroupLag warnings={group.warnings} />
              {inGroup && <FriendEvents events={group.events} />}
              {!preparing && <UpcomingPoi />}
            </div>
          </>
        )}
        <div className="hud-dashboard">
          <Speed stats={stats} fly={fly} />
          {!fly && (
            <>
              <section className="hud-resources" aria-label={t('hud.resources')}>
                <ResourceGauge resource="fuelL" icon="⛽" label="hud.fuel" />
                <ResourceGauge resource="stamina" icon="⚡" label="hud.stamina" />
                <ResourceGauge resource="satiety" icon="🍜" label="hud.satiety" />
                <ResourceGauge resource="hydration" icon="💧" label="hud.hydration" />
              </section>
              <div className="hud-dashboard-details">
                {!preparing && <Wallet />}
                <InjuryBadge />
              </div>
            </>
          )}
        </div>
        {!fly && <TouchControls />}
        {!fly && !pausedExceptMiniGame && !eventMiniGame && <StopMenu />}
        {room && !preparing && !paused && <TandemHud />}
        {!fly && !preparing && !photo && !cutscene && !miniGame && (
          <div className="hud-pinbar" ref={setPinHost}>
            <HudMenu
              actions={actions.filter((action) => canDrive || action.id !== 'autopilot')}
              session={state?.session}
            />
            <BackpackPanel />
            <HornButton />
            <WaveButton />
            {actions
              .filter(
                (action) =>
                  (canDrive || action.id !== 'autopilot') &&
                  action.id !== 'backpack' &&
                  action.id !== 'chat' &&
                  pins.includes(action.id) &&
                  (action.id !== 'photo' || canPhoto),
              )
              .map((action) => (
                <HudPin
                  key={action.id}
                  action={action}
                  className={
                    action.id === 'photo'
                      ? 'photo-entry'
                      : action.id === 'music'
                        ? 'music-entry'
                        : action.id === 'map'
                          ? 'map-entry'
                          : action.id === 'quests'
                            ? 'quests-entry'
                            : 'autopilot-entry'
                  }
                  aria-expanded={action.id === 'music' ? musicOpen : undefined}
                  onClick={action.id === 'music' ? () => setMusicOpen(!musicOpen) : action.run}
                />
              ))}
          </div>
        )}
        {!fly && (
          <MusicPanel
            pinHost={pinHost}
            // Các phím tắt khác tự ngủ khi chưa xuất phát; riêng phím M mở được cả lúc chuẩn bị.
            visible={!titleOpen && !photo && !finished && !cutscene && !miniGame}
          />
        )}
        {!fly && <EventCard />}
        <footer className="hud-footer">
          {(fly || canDrive) && (
            <span className="hud-keys">{t(fly ? 'world.controls' : 'ride.controls')}</span>
          )}
          {!fly && canDrive && !realDifficulty && (
            <span className="hud-keys">{t('hud.autopilot.controls')}</span>
          )}
          <FpsMeter stats={stats} />
          <DataCredits />
        </footer>
        <div className="hud-world-status" role="status">
          {stats.failed ? t('world.error') : !stats.ready ? t('app.loading') : ''}
        </div>
      </div>
      {room && !finished && !cutscene && <GroupChat room={room} pinHost={pinHost} />}
      {room && !finished && !cutscene && <GroupPhotoHud room={room} />}
      {questsOpen && <QuestLogPanel close={closeQuests} />}
      {bigMap && <BigMap friends={group.friends} close={closeBigMap} session={state?.session} />}
      <RescueOverlay />
      {rescuing && stats.failed && (
        <p className="rescue-error" role="status">
          {t('world.error')}
        </p>
      )}
      {saveFailed && (!finished || rescuing) && !cutscene && (
        <p className="hud-save-failed hud-panel" role="status">
          {t('hud.saveFailed')}
        </p>
      )}
      {!fly && busChoice && <BusChoice />}
      {!fly && <QuestNotice />}
      <CutsceneOverlay />
      {finished && !rescuing && (
        <>
          <TripSummary />
          <footer className="hud-footer photo-attribution">
            <span>{t('world.attribution')}</span>
          </footer>
        </>
      )}
      {photo && !finished && !cutscene && (
        <>
          <PhotoPanel />
          <footer className="hud-footer photo-attribution">
            <span>{t('world.attribution')}</span>
          </footer>
        </>
      )}
    </div>
  );
}
