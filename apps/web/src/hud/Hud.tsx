import { HornButton } from './HornButton';
import { WaveButton } from './WaveButton';
import { QuestLogPanel } from './QuestLogPanel';
import { QuestNotice } from './QuestNotice';
import { TandemHud } from './TandemHud';
import { TouchControls } from '../ride/TouchControls';
import { useRideScreen } from '../ride/ride-layout';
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
import { useGaugesAlways, useHudPins, type HudActionId } from './hud-prefs';
import { BackpackPanel } from './BackpackPanel';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';
import { t } from '../i18n';
import { useLocale } from '../i18n/locale-store';
import { placeName } from '../i18n/place-name';
import { getChatStore, getRoomStore } from '../net/room-client';
import { useGameStore } from '../state/game-store';
import { useTitleStore } from '../title/title-store';
import { FpsMeter } from '../world/FpsMeter';
import type { WorldStats } from '../world/FpsMeter';
import { Icon } from '../ui/icons';
import { BigMap } from './BigMap';
import { DataCredits } from './DataCredits';
import { HeightStrip, RoadSign } from './RoadAhead';
import { Alerts, FriendEvents, GroupLag, InjuryNote, WeatherSource } from './HudMessages';
import { useGroupHud } from './use-group-hud';
import { Pills, RestCard, Speed } from './HudStatus';
import { KeyLine } from './KeyLine';
import { MiniMap } from './MiniMap';
import { StopMenu, money } from './StopMenu';
import './hud.css';

const PIN_CLASSES: Record<HudActionId, string> = {
  backpack: 'backpack-toggle',
  photo: 'photo-entry',
  music: 'music-entry',
  chat: 'chat-toggle',
  autopilot: 'autopilot-entry',
  map: 'map-entry',
  quests: 'quests-entry',
};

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
  const { icon, emoji } = UPCOMING[poi.kind];
  return (
    <p className="hud-upcoming" data-testid="hud-upcoming">
      <span hidden>{emoji} </span>
      <Icon name={icon} size={18} />
      <span>
        {placeName(poi, locale)} · {distanceM} {t('poi.ahead')}
      </span>
    </p>
  );
}

const UPCOMING = {
  fuel: { icon: 'fuel', emoji: '⛽' },
  food: { icon: 'food', emoji: '🍜' },
  lodging: { icon: 'bed', emoji: '🛏' },
  repair: { icon: 'wrench', emoji: '🔧' },
} as const;

function SaveFailed() {
  return (
    <p className="hud-note hud-danger-note hud-save-failed" role="status">
      <Icon name="warning" size={26} />
      {t('hud.saveFailed')}
    </p>
  );
}

function GroupChat({
  room,
  pinHost,
  noteHost,
}: {
  room: NonNullable<ReturnType<typeof getRoomStore>>;
  pinHost: HTMLDivElement | null;
  noteHost: HTMLDivElement | null;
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
  return chat ? (
    <ChatPanel store={chat} variant="hud" pinHost={pinHost} noteHost={noteHost} />
  ) : null;
}

export function Hud({ stats, fly }: { stats: WorldStats; fly: boolean }) {
  useLocale();
  const pins = useHudPins();
  const { layout, touch } = useRideScreen();
  const gaugesAlways = useGaugesAlways();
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
  const [noteHost, setNoteHost] = useState<HTMLDivElement | null>(null);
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
      icon: 'map',
      emoji: '🗺️',
      key: 'N',
      label: 'hud.bigMap',
      run: () => setBigMap(true),
      disabled: Boolean(state?.session.pausedExceptHudOverlay),
    },
    {
      id: 'backpack',
      icon: 'backpack',
      emoji: '🎒',
      key: 'B',
      label: 'prep.bag',
      run: () => state?.session.toggleBackpack(),
      disabled: Boolean(state?.session.pausedExceptHudOverlay && !state.backpack),
    },
    {
      id: 'photo',
      icon: 'camera',
      emoji: '📸',
      key: 'P',
      label: 'hud.photo',
      run: () => state?.session.enterPhoto(),
      disabled: Boolean(state?.session.pausedExceptHudOverlay),
    },
    {
      id: 'music',
      icon: 'music',
      emoji: '🎵',
      key: 'M',
      label: 'hud.music',
      run: () => setMusicOpen(true),
    },
    ...(chat
      ? [
          {
            id: 'chat' as const,
            icon: 'chat' as const,
            emoji: '💬',
            key: 'Enter',
            label: 'chat.title' as const,
            run: () => openChat(chat),
            badge: unread,
          },
        ]
      : []),
    {
      id: 'autopilot',
      icon: 'motorbike',
      emoji: '🛵',
      key: 'L',
      label: 'hud.autopilotAction',
      run: () => state?.session.toggleAutopilot(),
      pressed: state?.autopilotOn,
      disabled: Boolean(state?.session.pausedExceptHudOverlay),
    },
    {
      id: 'quests',
      icon: 'quest-log',
      emoji: '📜',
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
  const canOpenMap = useGameStore((s) =>
    Boolean(s && !s.preparing && !s.session.pausedExceptHudOverlay),
  );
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
  const buttons = !fly && !preparing && !photo && !cutscene && !miniGame;
  const pin = (action: HudAction) => (
    <HudPin
      key={action.id}
      action={action}
      className={PIN_CLASSES[action.id]}
      aria-expanded={action.id === 'music' ? musicOpen : undefined}
      onClick={action.id === 'music' ? () => setMusicOpen(!musicOpen) : action.run}
    />
  );
  const pinned = actions.filter(
    (action) =>
      (canDrive || action.id !== 'autopilot') &&
      action.id !== 'backpack' &&
      action.id !== 'chat' &&
      pins.includes(action.id) &&
      (action.id !== 'photo' || canPhoto),
  );
  // On a phone the camera stands with the horn and the hand, where a thumb reaches it.
  const inHand = (action: HudAction) => layout !== 'computer' && action.id === 'photo';
  return (
    <div
      className="hud"
      data-layout={layout}
      data-touch={touch}
      data-rest={fly || (state?.atRest ?? true)}
      data-seat={state?.session.tandemRole ?? 'alone'}
      data-gauges={gaugesAlways ? 'always' : undefined}
    >
      <div hidden={photo || finished || cutscene}>
        <h1 className="hud-spoken">{t('app.title')}</h1>
        {!fly && <Vision />}
        <div className="hud-frame">
          <div className="hud-top">
            {!fly && (
              <>
                <RoadSign />
                <HeightStrip />
              </>
            )}
            {buttons && (
              <>
                <div className="hud-pinbar" ref={setPinHost}>
                  <BackpackPanel />
                  {pinned.filter((action) => !inHand(action)).map(pin)}
                </div>
                <div className="hud-hand">
                  <HornButton />
                  <WaveButton />
                  {pinned.filter(inHand).map(pin)}
                </div>
                <HudMenu
                  actions={actions.filter((action) => canDrive || action.id !== 'autopilot')}
                  session={state?.session}
                />
              </>
            )}
          </div>
          <div className="hud-said">
            {!fly && <Pills most={layout === 'computer' ? 4 : 2} />}
            <div className="hud-messages" ref={setNoteHost}>
              <p className="hud-note hud-danger-note cliff-warning" role="status">
                <Icon name="warning" size={26} />
                {t('hud.cliffWarn')}
              </p>
              <p className="hud-note brush-hint" role="status">
                {t('hud.denseBrush')}
              </p>
              {!fly && (
                <>
                  <Alerts />
                  <InjuryNote />
                  {saveFailed && !rescuing && <SaveFailed />}
                  <GroupLag warnings={group.warnings} />
                  {inGroup && <FriendEvents events={group.events} />}
                  <WeatherSource />
                </>
              )}
            </div>
          </div>
          {!fly && <RestCard wallet={!preparing} />}
          <button
            type="button"
            className="hud-map-open"
            aria-label={`${t('hud.bigMap')} (N)`}
            disabled={!canOpenMap}
            onClick={() => setBigMap(true)}
          >
            <Icon name="map" size={26} />
            <kbd aria-hidden="true">N</kbd>
          </button>
          <MiniMap friends={group.friends} />
          {!fly && !preparing && <UpcomingPoi />}
          {room && !preparing && !paused && <TandemHud />}
        </div>
        {/* On a phone the ring lies around the gas; who sits behind has neither. */}
        <Speed
          stats={stats}
          fly={fly}
          ring={layout === 'computer' || (!touch && state?.session.tandemRole !== 'passenger')}
        />
        {!fly && <TouchControls />}
        {!fly && !pausedExceptMiniGame && !eventMiniGame && <StopMenu />}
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
            <div className="hud-key-line">
              <KeyLine text={t(fly ? 'world.controls' : 'ride.controls')} />
              {!fly && !realDifficulty && <KeyLine text={t('hud.autopilot.controls')} />}
            </div>
          )}
          <FpsMeter stats={stats} />
          <DataCredits />
        </footer>
        <div className="hud-world-status" role="status">
          {stats.failed ? t('world.error') : !stats.ready ? t('app.loading') : ''}
        </div>
      </div>
      {room && !finished && !cutscene && (
        <GroupChat
          room={room}
          pinHost={pinHost}
          // In photo mode the messages of the ride are gone, but a word from a friend is not.
          noteHost={layout === 'computer' || photo ? null : noteHost}
        />
      )}
      {room && !finished && !cutscene && <GroupPhotoHud room={room} />}
      {questsOpen && <QuestLogPanel close={closeQuests} />}
      {bigMap && <BigMap friends={group.friends} close={closeBigMap} session={state?.session} />}
      <RescueOverlay />
      {rescuing && stats.failed && (
        <p className="rescue-error" role="status">
          {t('world.error')}
        </p>
      )}
      {saveFailed && (rescuing || (photo && !finished)) && !cutscene && <SaveFailed />}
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
