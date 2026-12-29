import { KeepsakeCabinetDialog } from '../hud/KeepsakeCabinet';
import { memo, useSyncExternalStore } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { usePassport } from '../passport/PassportProvider';
import { PassportScreen } from '../passport/PassportScreen';
import { getRoomStore, getTandemStore, getGroupRideSync, groupAvailable } from '../net/room-client';
import { GroupLobby, GroupBanner } from './GroupLobby';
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
  seasonForMonth,
  SIM_CONSTANTS,
} from '@phuot/shared';
import type { BikeOption, DifficultyId, Inventory, PartId, SeasonId } from '@phuot/shared';
import { t } from '../i18n';
import { setLocale, useLocale } from '../i18n/locale-store';
import type { MessageKey } from '../i18n';
import { useGameStore } from '../state/game-store';
import { PrepSteps } from './PrepSteps';
import { DifficultyChoice, RoomSeason, SeasonChoice } from './StepTrip';
import { BikeChoice, MaintenanceChoice, PairBike } from './StepBike';
import { PackList, PackLoad } from './StepPack';
import { Receipt, WeatherChoice } from './StepBudget';
import { SavedTrip } from './SavedTrip';
import { startTrip } from './start-solo-trip';
import { TitleScene } from '../title/TitleScene';
import { refuseTrip, showTitle, titleScene, useTitleStore } from '../title/title-store';
import { BrocadeStrip } from '../ui/BrocadeStrip';
import { Button } from '../ui/Button';
import { Icon } from '../ui/icons';
import { clearSave, loadSave } from '../lib/save-storage';
import type { SimSession } from '../ride/sim-session';
import { TandemRuntime, pairRentalShareVnd } from '../net/tandem-runtime';
import './prep.css';

const steps = ['prep.step1', 'prep.step2', 'prep.step3', 'prep.step4'] as const;
const TOOL = 'ui-button ui-button-solid prep-tool';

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
    const box = list?.closest('.prep-scroll');
    const body = list?.nextElementSibling;
    if (!list || !box || !body) return;
    // Thanh bước dính trên đầu vùng cuộn, nên chỉ phần dưới nó cho biết đã cuộn tới đâu.
    box.scrollTop +=
      body.getBoundingClientRect().top -
      box.getBoundingClientRect().top -
      list.getBoundingClientRect().height;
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
  const title = useTitleStore();
  if (!s?.preparing) return null;
  // Cảnh đúng mùa và giờ sắp đi: của phòng, của chuyến đang dở, hoặc vừa chọn ở màn mở đầu.
  const scene = session.group
    ? { seasonId, clockMin: SIM_CONSTANTS.startClockMin }
    : titleScene({ ...title, save });
  const hour = scene.clockMin / 60;
  // Phòng chờ còn giao diện cũ tới việc 5.x; chọn nhân vật mở từ đó thì đã là giao diện mới.
  const lobbyOpen = groupOpen && !!roomStore && !characterOpen;
  const bike = bikes.find((b) => b.id === selectedBikeId) ?? bikes[0]!;
  const condition = rentalCondition(s.seed);
  const costs = {
    rental: pair ? pairRentalShareVnd(bike.rentalVnd, pair.role) : bike.rentalVnd,
    maintenance: maintenanceCost(passenger ? [] : maintain, maintenanceVnd),
    goods: packTotals(inventory, items).priceVnd,
  };
  const remaining =
    difficulties[difficulty].startMoneyVnd - costs.rental - costs.maintenance - costs.goods;
  const goTo = (next: number) => {
    setStep(next);
    setReason(undefined);
  };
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
        className={`prep-screen ${lobbyOpen ? 'prep-old hud-panel' : 'prep-sheet ui-on-indigo'}`}
        data-view={characterOpen ? 'character' : undefined}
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
        {!lobbyOpen && (
          <>
            <div className="prep-scene">
              <TitleScene hour={hour} seasonId={scene.seasonId} />
            </div>
            <div className="prep-edge">
              <BrocadeStrip />
            </div>
          </>
        )}
        <div
          role="group"
          aria-label={t('locale.label')}
          className={lobbyOpen ? undefined : 'prep-locale'}
        >
          {(['vi', 'en'] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={
                lobbyOpen ? `poi-button${locale === value ? ' prep-primary' : ''}` : undefined
              }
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
              <header className="prep-head">
                <h2 id="prep-title">{t('prep.title')}</h2>
                <p>{t('prep.subtitle')}</p>
              </header>
              {session.group && roomStore && <GroupBanner store={roomStore} />}
              {/* One scroll region keeps both saved-trip cards and preparation controls reachable. */}
              <div className="prep-scroll">
                {session.groupPersistent && roomStore && !session.group && (
                  <div className="prep-paper">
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
                  </div>
                )}
                {save && !session.group ? (
                  <SavedTrip
                    save={save}
                    confirming={confirmNew}
                    resumeButton={resumeButton}
                    confirmButton={confirmButton}
                    onResume={() => {
                      if (session.resume(save) === 'unavailable') {
                        refuseTrip();
                        setSave(null);
                        setReason('prep.resumeUnavailable');
                      } else {
                        void account.getState().ensureGuest();
                      }
                    }}
                    onAsk={() => setConfirmNew(true)}
                    onErase={() => {
                      clearSave();
                      setSave(null);
                      setConfirmNew(false);
                    }}
                    onCancel={() => setConfirmNew(false)}
                  />
                ) : (
                  <>
                    <PrepSteps
                      ref={stepList}
                      titles={steps}
                      step={step}
                      locked={loading}
                      onStep={goTo}
                    />
                    <div className="prep-body prep-step" key={step}>
                      <h3 ref={heading} tabIndex={-1}>
                        {t(steps[step]!)}
                      </h3>
                      {step === 0 && (
                        <>
                          <DifficultyChoice
                            value={difficulty}
                            locked={!!session.group}
                            onChange={setDifficulty}
                          />
                          {session.group ? (
                            <RoomSeason id={seasonId} />
                          ) : (
                            <SeasonChoice value={seasonId} onChange={chooseSeason} />
                          )}
                        </>
                      )}
                      {pair && (step === 1 || step === 3) && (
                        <PairBike
                          bike={passenger && !pairBikeId ? undefined : bike}
                          partnerName={partnerName}
                          shareVnd={costs.rental}
                        />
                      )}
                      {step === 1 && !passenger && (
                        <>
                          <BikeChoice value={bikeId} onChange={setBikeId} />
                          <MaintenanceChoice
                            condition={condition}
                            value={maintain}
                            onChange={setMaintain}
                          />
                        </>
                      )}
                      {step === 2 && (
                        <>
                          <PackLoad inventory={inventory} />
                          <PackList
                            inventory={inventory}
                            onRemove={(id) => {
                              setInventory(removeItem(inventory, id));
                              setReason(undefined);
                            }}
                            onAdd={(id) => {
                              const result = addItem(inventory, id, items, packLimits);
                              if (result.ok) {
                                setInventory(result.inventory);
                                setReason(undefined);
                              } else setReason(`prep.${result.reason}`);
                            }}
                          />
                        </>
                      )}
                      {step === 3 && (
                        <div className="prep-budget">
                          <WeatherChoice
                            checked={realWeather && weatherAvailable}
                            available={weatherAvailable}
                            loading={loading}
                            onChange={setRealWeather}
                          />
                          <Receipt
                            costs={passenger ? { ...costs, maintenance: undefined } : costs}
                            remaining={remaining}
                          />
                          <PackLoad inventory={inventory} />
                          <p className="prep-seed">
                            {t('prep.seed')}: {s.seed}
                          </p>
                        </div>
                      )}
                    </div>
                    <footer>
                      {/* Cạnh nút bị khoá: nằm cuối danh sách thì người chơi không thấy vì sao. */}
                      {step === 3 && remaining < 0 && (
                        <p className="prep-reason" role="alert">
                          <Icon name="warning" size={22} />
                          {t('prep.insufficientFunds')}
                        </p>
                      )}
                      {reason && (
                        <p className="prep-reason" role="status">
                          <Icon name="warning" size={22} />
                          {t(reason)}
                        </p>
                      )}
                      <Button
                        variant="outline"
                        disabled={step === 0 || loading}
                        onClick={() => goTo(step - 1)}
                      >
                        <Icon name="arrow-left" size={20} />
                        {t('prep.back')}
                      </Button>
                      <Button
                        variant="primary"
                        shape="compact"
                        aria-label={`${t(step === 3 ? 'prep.start' : 'prep.next')} →`}
                        disabled={
                          loading ||
                          (passenger && !pairBikeId && step >= 1) ||
                          (step === 3 && remaining < 0)
                        }
                        onClick={() => {
                          if (step === 3) void start();
                          else goTo(step + 1);
                        }}
                      >
                        {t(step === 3 ? 'prep.start' : 'prep.next')}
                        <Icon name="arrow-right" size={22} />
                      </Button>
                    </footer>
                  </>
                )}
              </div>
              {!session.group && (
                <div className="prep-group-entry">
                  <Button
                    className="prep-tool"
                    disabled={!groupAvailable()}
                    onClick={() => setGroupOpen(true)}
                  >
                    <Icon name="group" size={26} />
                    {t('group.entry')}
                  </Button>
                  {!groupAvailable() && <small>{t('group.unavailable')}</small>}
                </div>
              )}
            </>
          )}
        </div>
        {/* Append after existing controls to preserve resume/new-trip and wizard Tab order. */}
        {/* One shared row: an extra row would squeeze the scroll region and hide the rejoin button. */}
        <div className={lobbyOpen ? 'prep-extras' : 'prep-tools'}>
          <button
            type="button"
            className={
              lobbyOpen
                ? 'poi-button'
                : characterOpen
                  ? 'ui-button ui-button-primary ui-button-compact'
                  : TOOL
            }
            aria-expanded={characterOpen}
            aria-controls="character-picker"
            onClick={() => setCharacterOpen(!characterOpen)}
          >
            {!lobbyOpen && <Icon name={characterOpen ? 'arrow-left' : 'helmet'} size={26} />}
            {t(characterOpen ? 'character.close' : 'character.title')}
          </button>
          <button
            ref={passportButton}
            type="button"
            className={lobbyOpen ? 'poi-button' : TOOL}
            onClick={() => setPassportOpen(true)}
          >
            {!lobbyOpen && <Icon name="stamp" size={26} />}
            {t('passport.title')}
          </button>
          <button
            ref={cabinetButton}
            type="button"
            className={lobbyOpen ? 'poi-button' : TOOL}
            onClick={() => setCabinetOpen(true)}
          >
            {!lobbyOpen && <Icon name="star" size={26} />}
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
