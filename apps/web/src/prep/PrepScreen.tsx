import { KeepsakeCabinetDialog } from '../hud/KeepsakeCabinet';
import { memo, useSyncExternalStore } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { usePassport } from '../passport/PassportProvider';
import { PassportScreen } from '../passport/PassportScreen';
import { getRoomStore, getTandemStore, getGroupRideSync, groupAvailable } from '../net/room-client';
import { GroupLobby, GroupBanner, SeasonPicker } from './GroupLobby';
import { CharacterPicker } from './CharacterPicker';
import { GroupRejoinCard } from './GroupRejoinCard';
import { fetchWeather } from '../lib/weather';
import { useEffect, useRef, useState } from 'react';
import { bikes, difficulties, items, packLimits, maintenanceVnd } from '@phuot/content';
import {
  parseTandemMessage,
  addItem,
  removeItem,
  packTotals,
  rentalCondition,
  maintenanceCost,
  finalizePrep,
  timeOfDay,
  seasonForMonth,
} from '@phuot/shared';
import type { BikeOption, DifficultyId, Inventory, PartId, SeasonId } from '@phuot/shared';
import { t } from '../i18n';
import { setLocale, useLocale } from '../i18n/locale-store';
import type { MessageKey } from '../i18n';
import { useGameStore } from '../state/game-store';
import { money } from '../hud/StopMenu';
import { icons, PackTotals } from './Pack';
import { startTrip } from './start-solo-trip';
import { refuseTrip, showTitle, useTitleStore } from '../title/title-store';
import { clearSave, loadSave } from '../lib/save-storage';
import type { SimSession } from '../ride/sim-session';
import { TandemRuntime, pairRentalShareVnd } from '../net/tandem-runtime';
const steps = ['prep.step1', 'prep.step2', 'prep.step3', 'prep.step4'] as const;
const parts: PartId[] = ['tyre', 'brake', 'chain', 'oil'];
export const PrepScreen = memo(function PrepScreen() {
  const session = useGameStore((state) => state?.session);
  if (!session) return null;
  return <PrepFlow session={session} />;
});
function PrepFlow({ session }: { session: SimSession }) {
  const s = useGameStore(
    useShallow((value) =>
      value ? { session: value.session, preparing: value.preparing, seed: value.seed } : null,
    ),
  );
  const { passport, account, catalog } = usePassport();
  const [characterOpen, setCharacterOpen] = useState(false);
  const [cabinetOpen, setCabinetOpen] = useState(false);
  const cabinetButton = useRef<HTMLButtonElement>(null);
  const wasCabinetOpen = useRef(false);
  useEffect(() => {
    if (!cabinetOpen && wasCabinetOpen.current) cabinetButton.current?.focus();
    wasCabinetOpen.current = cabinetOpen;
  }, [cabinetOpen]);
  const [passportOpen, setPassportOpen] = useState(false);
  const passportButton = useRef<HTMLButtonElement>(null);
  const wasPassportOpen = useRef(false);
  useEffect(() => {
    // Making the prep panel inert blurs the opener before the dialog can remember it.
    if (!passportOpen && wasPassportOpen.current) passportButton.current?.focus();
    wasPassportOpen.current = passportOpen;
  }, [passportOpen]);
  const locale = useLocale();
  // Phòng chờ mở từ màn mở đầu thì khi bấm quay lại phải về đúng màn đó.
  const [fromTitle] = useState(() => useTitleStore.getState().entry === 'lobby');
  const [groupOpen, setGroupOpen] = useState(fromTitle);
  const [roomStore] = useState(getRoomStore);
  const roomStatus = useSyncExternalStore(
    (notify) => roomStore?.subscribe(notify) ?? (() => {}),
    () => roomStore?.getState().status ?? 'idle',
  );
  const enteredRoom = useRef<string | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const stepList = useRef<HTMLElement>(null);
  const shownView = useRef(`0 ${groupOpen}`);
  const resumeButton = useRef<HTMLButtonElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const [save, setSave] = useState(() => {
    if (!session.persistent) return null;
    const result = loadSave();
    return result.ok && !result.save.stats.finished ? result.save : null;
  });
  const [confirmNew, setConfirmNew] = useState(false);
  const [step, setStep] = useState(0);
  const [difficulty, setDifficulty] = useState<DifficultyId>('phuot');
  const currentSeasonId = seasonForMonth(new Date().getMonth() + 1);
  const [selectedSeasonId, setSelectedSeasonId] = useState<SeasonId>(
    () => useTitleStore.getState().seasonId,
  );
  // Nhóm dùng mùa phiên chơi đã nhận từ phòng, kể cả phòng cũ thiếu seasonId.
  const seasonId = session.group ? session.seasonId : selectedSeasonId;
  const weatherAvailable = seasonId === currentSeasonId;
  const [bikeId, setBikeId] = useState<BikeOption['id']>('wave');
  const tandem = getTandemStore();
  const pairSession = useSyncExternalStore(
    (notify) => tandem?.subscribe(notify) ?? (() => {}),
    () => tandem?.getState().session,
  );
  const pair =
    session.group && pairSession?.state.kind === 'paired' ? pairSession.state : undefined;
  useEffect(() => {
    if (!tandem || !s?.preparing) return;
    const timer = setInterval(() => {
      const current = tandem.getState().session.state;
      if (
        current.kind === 'paired' &&
        roomStore?.getState().members.some((m) => m.userId === current.partnerId)
      )
        tandem.getState().dispatch({ type: 'partner-seen' });
    }, 1000);
    return () => clearInterval(timer);
  }, [tandem, roomStore, s?.preparing]);
  const partnerId = pair?.partnerId;
  const passenger = pair?.role === 'passenger';
  const [pairChoice, setPairChoice] = useState<{ partnerId: string; bikeId: string }>();
  const pairBikeId = pairChoice?.partnerId === pair?.partnerId ? pairChoice?.bikeId : undefined;
  const selectedBikeId = passenger ? pairBikeId : bikeId;
  const partnerName =
    roomStore?.getState().members.find((m) => m.userId === pair?.partnerId)?.nickname ??
    t('group.you');
  useEffect(
    () =>
      roomStore?.getState().onSignal((kind, data) => {
        if (kind !== 'tandem') return;
        const message = parseTandemMessage(data);
        const state = tandem?.getState().session.state;
        if (
          message?.type === 'bike-choice' &&
          state?.kind === 'paired' &&
          state.role === 'passenger' &&
          message.from === state.partnerId &&
          message.to === roomStore.getState().userId &&
          bikes.some((b) => b.id === message.bikeId)
        ) {
          setPairChoice({ partnerId: message.from, bikeId: message.bikeId });
        }
      }),
    [roomStore, tandem],
  );
  // The effect sends each choice once; a slow heartbeat lets a peer entering prep later catch up
  // without spending Supabase quota every second or duplicating the click handler.
  useEffect(() => {
    if (!partnerId || passenger || !s?.preparing) return;
    const sync = getGroupRideSync();
    const me = roomStore?.getState().userId;
    if (!tandem || !sync || !me) return;
    const runtime = new TandemRuntime({ me, store: tandem, sync, sim: session, now: Date.now });
    runtime.shareBikeChoice(bikeId);
    const timer = setInterval(() => {
      if (session.preparing && roomStore?.getState().members.some((m) => m.userId === partnerId))
        runtime.shareBikeChoice(bikeId);
    }, 5000);
    return () => clearInterval(timer);
  }, [partnerId, passenger, bikeId, roomStore, tandem, session, s?.preparing]);
  const [maintain, setMaintain] = useState<PartId[]>([]);
  const [inventory, setInventory] = useState<Inventory>({});
  const [realWeather, setRealWeather] = useState(false);
  const chooseSeason = (id: SeasonId) => {
    setSelectedSeasonId(id);
    // Quay lại màn mở đầu thì cảnh núi vẫn đúng mùa vừa chọn.
    useTitleStore.setState({ seasonId: id });
    // Dự báo là của hôm nay nên không giữ lựa chọn khi chuyển sang mùa khác.
    if (id !== currentSeasonId) setRealWeather(false);
  };
  const [loading, setLoading] = useState(false);
  const [reason, setReason] = useState<MessageKey>();
  useEffect(() => {
    if (!s?.preparing || groupOpen) return;
    const target = save
      ? confirmNew
        ? confirmButton.current
        : resumeButton.current
      : heading.current;
    target?.focus({ preventScroll: true });
  }, [step, s?.preparing, save, confirmNew, groupOpen]);
  useEffect(() => {
    const view = `${step} ${groupOpen}`;
    if (shownView.current === view) return;
    shownView.current = view;
    // Nút ghim nên bấm được từ giữa trang: bước mới (và màn sau phòng chờ) phải mở ra từ đầu.
    const list = stepList.current;
    if (!list) return;
    const margin = parseFloat(getComputedStyle(list).marginTop);
    // Màn hình cao cuộn phần giữa, màn hình thấp cuộn cả khung.
    for (const box of [list.closest('.prep-scroll'), list.closest('.prep-screen')])
      if (box)
        box.scrollTop +=
          list.getBoundingClientRect().top - box.getBoundingClientRect().top - margin;
  }, [step, groupOpen]);
  useEffect(
    () =>
      roomStore?.subscribe((state) => {
        if (state.status !== 'started' || !state.room || enteredRoom.current === state.room.code)
          return;
        enteredRoom.current = state.room.code;
        if (session.enterGroup(state.room)) {
          setDifficulty(state.room.difficultyId);
          setSave(null);
          setStep(0);
          setGroupOpen(false);
          setCharacterOpen(false);
        }
      }),
    [roomStore, session],
  );
  if (!s?.preparing) return null;
  const bike = bikes.find((b) => b.id === selectedBikeId) ?? bikes[0]!;
  const condition = rentalCondition(s.seed);
  const costs = {
    rental: pair ? pairRentalShareVnd(bike.rentalVnd, pair.role) : bike.rentalVnd,
    maintenance: maintenanceCost(passenger ? [] : maintain, maintenanceVnd),
    goods: packTotals(inventory, items).priceVnd,
  };
  const remaining =
    difficulties[difficulty].startMoneyVnd - costs.rental - costs.maintenance - costs.goods;
  const start = async () => {
    if (passenger && !pairBikeId) return;
    const result = finalizePrep({
      difficulty: difficulties[difficulty],
      seed: s.seed,
      startWeekday: 6,
      bike: { ...bike, rentalVnd: costs.rental },
      maintain: passenger ? [] : maintain,
      inventory,
      catalog: items,
      limits: packLimits,
      maintenancePrices: maintenanceVnd,
    });
    if (result.ok) {
      const useRealWeather = realWeather && weatherAvailable;
      if (useRealWeather) {
        setLoading(true);
        const forecast = await fetchWeather();
        s.session.setForecast(forecast, forecast ? 'used' : 'fallback');
        setLoading(false);
      }
      startTrip(s.session, () => account.getState().ensureGuest(), {
        result,
        choice: { difficultyId: difficulty, bikeId: bike.id, inventory, maintain },
        seasonId,
        startClockMin: useTitleStore.getState().clockMin,
        realWeather: useRealWeather,
      });
    } else setReason(`prep.${result.reason}`);
  };
  return (
    // Keep map controls below the preparation dialog, including the mobile picker.
    <div className="prep-backdrop z-10">
      <section
        inert={passportOpen || cabinetOpen}
        className={`hud-panel prep-screen${session.group ? ' group-prep' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="prep-title"
        onKeyDown={(event) => {
          // Giữ Enter sinh ra một loạt lần bấm, trôi qua cả câu hỏi có xoá chuyến đang dở không.
          if (event.key === 'Enter' && event.repeat) event.preventDefault();
          if (event.key !== 'Tab') return;
          const controls = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>(
              'button:not(:disabled), input:not(:disabled)',
            ),
          );
          const first = controls[0];
          const last = controls.at(-1);
          if (
            event.shiftKey &&
            (document.activeElement === first ||
              document.activeElement === heading.current ||
              document.activeElement === event.currentTarget.querySelector('#prep-title'))
          ) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
      >
        <div role="group" aria-label={t('locale.label')}>
          {(['vi', 'en'] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={`poi-button${locale === value ? ' prep-primary' : ''}`}
              aria-label={t(`locale.${value}Label`)}
              aria-pressed={locale === value}
              onClick={() => setLocale(value)}
            >
              {t(`locale.${value}`)}
            </button>
          ))}
        </div>
        {/* Keep lobby state while editing; only the visible picker owns a preview context. */}
        {characterOpen && !cabinetOpen && <CharacterPicker />}
        <div style={{ display: characterOpen ? 'none' : 'contents' }}>
          {groupOpen && roomStore ? (
            <GroupLobby
              store={roomStore}
              seasonId={selectedSeasonId}
              onSeasonChange={chooseSeason}
              onBack={() => {
                if (fromTitle) {
                  showTitle('invite');
                  return;
                }
                setGroupOpen(false);
                heading.current?.focus();
              }}
            />
          ) : (
            <>
              <header>
                <span className="prep-mascot" aria-hidden="true">
                  🛵 ✿
                </span>
                <h2 id="prep-title">{t('prep.title')}</h2>
                <p>{t('prep.subtitle')}</p>
              </header>
              {session.group && roomStore && <GroupBanner store={roomStore} />}
              {/* One scroll region keeps both saved-trip cards and preparation controls reachable. */}
              <div className="prep-scroll">
                {session.groupPersistent && roomStore && !session.group && (
                  <GroupRejoinCard
                    store={roomStore}
                    onRejoin={async (groupSave, nickname) => {
                      const previous = enteredRoom.current;
                      // Rejoin must restore the snapshot, not let the start subscriber reset the trip.
                      enteredRoom.current = groupSave.roomCode;
                      await roomStore.getState().rejoin(nickname, groupSave.roomCode);
                      const state = roomStore.getState();
                      if (state.status === 'started' && state.room) {
                        const result = session.resumeGroup(state.room, groupSave.save);
                        if (result === 'success') return result;
                        await state.leave();
                        enteredRoom.current = previous;
                        return result;
                      }
                      // Failed attempts must not suppress a later ordinary lobby departure.
                      enteredRoom.current = previous;
                      return undefined;
                    }}
                  />
                )}
                {save && !session.group ? (
                  <div className="prep-body">
                    <article className="prep-card" data-testid="resume-card">
                      <h3>{t('prep.savedTrip')}</h3>
                      <p>
                        {(save.ride.distM / 1000).toFixed(1)} {t('world.km')} ·{' '}
                        {t('prep.savedTime')
                          .replace('{day}', String(timeOfDay(save.sim.clockMin).day + 1))
                          .replace(
                            '{hour}',
                            String(timeOfDay(save.sim.clockMin).hour).padStart(2, '0'),
                          )
                          .replace(
                            '{minute}',
                            String(timeOfDay(save.sim.clockMin).minute).padStart(2, '0'),
                          )}
                        {' · '}
                        {t('prep.step1')}: {t(`prep.${save.difficultyId}`)}
                      </p>
                      {confirmNew ? (
                        <>
                          <p>{t('prep.eraseTrip')}</p>
                          <button
                            ref={confirmButton}
                            className="poi-button prep-primary"
                            onClick={() => {
                              clearSave();
                              setSave(null);
                              setConfirmNew(false);
                            }}
                          >
                            {t('prep.confirmNew')}
                          </button>{' '}
                          <button className="poi-button" onClick={() => setConfirmNew(false)}>
                            {t('prep.cancelNew')}
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            ref={resumeButton}
                            className="poi-button prep-primary"
                            onClick={() => {
                              if (session.resume(save) === 'unavailable') {
                                refuseTrip();
                                setSave(null);
                                setReason('prep.resumeUnavailable');
                              } else {
                                void account.getState().ensureGuest();
                              }
                            }}
                          >
                            {t('prep.resume')}
                          </button>{' '}
                          <button className="poi-button" onClick={() => setConfirmNew(true)}>
                            {t('prep.newTrip')}
                          </button>
                        </>
                      )}
                    </article>
                  </div>
                ) : (
                  <>
                    <nav className="prep-steps" ref={stepList}>
                      {steps.map((key, i) => (
                        <button
                          key={key}
                          className="poi-button"
                          aria-current={step === i ? 'step' : undefined}
                          disabled={i > step || loading}
                          onClick={() => {
                            setStep(i);
                            setReason(undefined);
                          }}
                        >
                          {i + 1} · {t(key)}
                        </button>
                      ))}
                    </nav>
                    <div className="prep-body" key={step}>
                      <h3 ref={heading} tabIndex={-1}>
                        {t(steps[step]!)}
                      </h3>
                      {step === 0 && (
                        <>
                          <div className="prep-grid">
                            {Object.values(difficulties).map((d) => (
                              <button
                                className="poi-button prep-card"
                                aria-pressed={difficulty === d.id}
                                key={d.id}
                                disabled={!!session.group}
                                onClick={() => setDifficulty(d.id)}
                              >
                                <span aria-hidden="true">
                                  {d.id === 'relaxed' ? '🌼' : d.id === 'phuot' ? '🏕' : '⛰'}
                                </span>
                                <strong>{t(`prep.${d.id}`)}</strong>
                                <p>{t(`prep.${d.id}Desc`)}</p>
                                <b>{money(d.startMoneyVnd)}</b>
                              </button>
                            ))}
                          </div>
                          {session.group ? (
                            <p data-testid="prep-room-season">
                              {t('season.label')} · <strong>{t(`season.${seasonId}.name`)}</strong>
                              {' · '}
                              {t(`season.${seasonId}.months`)}
                              <br />
                              {t(`season.${seasonId}.description`)}
                            </p>
                          ) : (
                            <SeasonPicker value={seasonId} onChange={chooseSeason} />
                          )}
                        </>
                      )}
                      {pair && (step === 1 || step === 3) && (
                        <article className="prep-card" role="status" data-testid="tandem-bike">
                          <strong>🛵 {t('tandem.bike')}</strong>
                          {passenger && !pairBikeId ? (
                            <p>{t('tandem.waitBike').replace('{name}', partnerName)}</p>
                          ) : (
                            <>
                              <p>{t(`prep.${bike.id}`)}</p>
                              <p>
                                {t('tandem.split')
                                  .replace('{share}', money(costs.rental))
                                  .replace('{total}', money(bike.rentalVnd))}
                              </p>
                            </>
                          )}
                        </article>
                      )}
                      {step === 1 && !passenger && (
                        <>
                          <div className="prep-grid">
                            {bikes.map((b) => (
                              <button
                                className="poi-button prep-card"
                                key={b.id}
                                aria-pressed={bikeId === b.id}
                                onClick={() => {
                                  setBikeId(b.id);
                                }}
                              >
                                <span aria-hidden="true">🛵</span>
                                <strong>{t(`prep.${b.id}`)}</strong>
                                <b>
                                  {Math.round(b.params.maxSpeedMps * 3.6)} {t('ride.speedUnit')} ·{' '}
                                  {money(b.rentalVnd)}
                                </b>
                                <p>{t(`prep.${b.id}Desc`)}</p>
                              </button>
                            ))}
                          </div>
                          <div className="prep-maintenance">
                            {parts.map((part) => (
                              <label key={part}>
                                <span>
                                  {t(`prep.${part}`)} ·{' '}
                                  {maintain.includes(part) ? 100 : condition[part]}%
                                </span>
                                <progress
                                  max="100"
                                  value={maintain.includes(part) ? 100 : condition[part]}
                                />
                                <span>
                                  <input
                                    type="checkbox"
                                    checked={maintain.includes(part)}
                                    onChange={(e) =>
                                      setMaintain(
                                        e.target.checked
                                          ? [...maintain, part]
                                          : maintain.filter((p) => p !== part),
                                      )
                                    }
                                  />{' '}
                                  {t('prep.maintenance')} · {money(maintenanceVnd[part])}
                                </span>
                              </label>
                            ))}
                          </div>
                        </>
                      )}
                      {step === 2 && (
                        <>
                          <PackTotals inventory={inventory} />
                          <div className="prep-items">
                            {items.map((item) => (
                              <article
                                className="prep-item"
                                key={item.id}
                                data-testid={`item-${item.id}`}
                              >
                                <strong>
                                  {icons[item.id]} {t(`prep.${item.id}`)}
                                </strong>
                                <p>
                                  {money(item.priceVnd)} · {item.volumeL} {t('hud.liter')} ·{' '}
                                  {item.weightKg} {t('prep.kg')}
                                </p>
                                <div>
                                  <button
                                    className="poi-button"
                                    aria-label={`${t('prep.remove')} ${t(`prep.${item.id}`)}`}
                                    disabled={!inventory[item.id]}
                                    onClick={() => {
                                      setInventory(removeItem(inventory, item.id));
                                      setReason(undefined);
                                    }}
                                  >
                                    −
                                  </button>
                                  <output>{inventory[item.id] ?? 0}</output>
                                  <button
                                    className="poi-button"
                                    aria-label={`${t('prep.add')} ${t(`prep.${item.id}`)}`}
                                    onClick={() => {
                                      const result = addItem(inventory, item.id, items, packLimits);
                                      if (result.ok) {
                                        setInventory(result.inventory);
                                        setReason(undefined);
                                      } else setReason(`prep.${result.reason}`);
                                    }}
                                  >
                                    +
                                  </button>
                                </div>
                              </article>
                            ))}
                          </div>
                        </>
                      )}
                      {step === 3 && (
                        <>
                          <label className="weather-toggle">
                            <input
                              type="checkbox"
                              checked={realWeather && weatherAvailable}
                              disabled={loading || !weatherAvailable}
                              aria-describedby={
                                !weatherAvailable ? 'season-weather-hint' : undefined
                              }
                              onChange={(event) => setRealWeather(event.target.checked)}
                            />
                            {t('weather.toggle')}
                          </label>
                          {!weatherAvailable && (
                            <p id="season-weather-hint">{t('season.weatherHint')}</p>
                          )}
                          {loading && <p role="status">{t('weather.loading')}</p>}
                          <div className="prep-receipt">
                            {(Object.keys(costs) as (keyof typeof costs)[])
                              .filter((key) => !passenger || key !== 'maintenance')
                              .map((key) => (
                                <p key={key}>
                                  <span>{t(`prep.${key}`)}</span>
                                  <strong>{money(costs[key])}</strong>
                                </p>
                              ))}
                            <p className={remaining < 0 ? 'prep-error' : ''}>
                              <span>{t('prep.remaining')}</span>
                              <strong data-testid="prep-remaining">{money(remaining)}</strong>
                            </p>
                          </div>
                          <PackTotals inventory={inventory} />
                          <small>
                            {t('prep.seed')}: {s.seed}
                          </small>
                        </>
                      )}
                    </div>
                    <footer>
                      {/* Cạnh nút bị khoá: nằm cuối danh sách thì người chơi không thấy vì sao. */}
                      {step === 3 && remaining < 0 && (
                        <p className="prep-error" role="alert">
                          {t('prep.insufficientFunds')}
                        </p>
                      )}
                      {reason && (
                        <p className="prep-error" role="status">
                          {t(reason)}
                        </p>
                      )}
                      <button
                        className="poi-button"
                        disabled={step === 0 || loading}
                        onClick={() => {
                          setStep(step - 1);
                          setReason(undefined);
                        }}
                      >
                        {t('prep.back')}
                      </button>
                      <button
                        className="poi-button prep-primary"
                        disabled={
                          loading ||
                          (passenger && !pairBikeId && step >= 1) ||
                          (step === 3 && remaining < 0)
                        }
                        onClick={() => {
                          if (step === 3) void start();
                          else {
                            setStep(step + 1);
                            setReason(undefined);
                          }
                        }}
                      >
                        {t(step === 3 ? 'prep.start' : 'prep.next')} →
                      </button>
                    </footer>
                  </>
                )}
              </div>
              {!session.group && (
                <div className="group-entry">
                  <button
                    className="poi-button"
                    disabled={!groupAvailable()}
                    onClick={() => setGroupOpen(true)}
                  >
                    {t('group.entry')}
                  </button>
                  {!groupAvailable() && <small>{t('group.unavailable')}</small>}
                </div>
              )}
            </>
          )}
        </div>
        {/* Append after existing controls to preserve resume/new-trip and wizard Tab order. */}
        {/* One shared row: an extra row would squeeze the scroll region and hide the rejoin button. */}
        <div className="prep-extras">
          <button
            className="poi-button"
            aria-expanded={characterOpen}
            aria-controls="character-picker"
            onClick={() => setCharacterOpen(!characterOpen)}
          >
            {t(characterOpen ? 'character.close' : 'character.title')}
          </button>
          <button ref={passportButton} className="poi-button" onClick={() => setPassportOpen(true)}>
            {t('passport.title')}
          </button>
          <button ref={cabinetButton} className="poi-button" onClick={() => setCabinetOpen(true)}>
            {t('cabinet.title')}
          </button>
        </div>
      </section>
      {cabinetOpen && <KeepsakeCabinetDialog close={() => setCabinetOpen(false)} />}
      {passportOpen && (
        <PassportScreen
          passport={passport}
          account={account}
          catalog={catalog}
          canSwitchAccount={session.preparing && roomStatus === 'idle'}
          onClose={() => setPassportOpen(false)}
        />
      )}
    </div>
  );
}
