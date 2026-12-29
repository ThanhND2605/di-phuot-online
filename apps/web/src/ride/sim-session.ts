import {
  reconcileQuestLog,
  createQuestLog,
  type QuestLog,
  type Quest,
  type SoundEffect,
  decideReward,
  recordFall,
  recordRide,
  finishedTripFrom,
  type FallKind,
  type FinishedTrip,
  type JournalPlace,
  RewardClaimSchema,
  type RewardClaim,
  type RoundOutcome,
  availableChoices,
  chunkCount,
  ROUTE_CHUNK_LENGTH_M,
  CORN_CONFIG,
  PATCH_CONFIG,
  WEAVE_CONFIG,
  THROW_CON_CONFIG,
  PACKING_CONFIG,
  PACKING_BONUS_VND,
  questPackingCargo,
  eat,
  KHEN_CONFIG,
  POUND_CAKE_CONFIG,
  SHUTTLECOCK_CONFIG,
  miniGameTitles,
  HERD_CONFIG,
  BOAT_CONFIG,
} from '@phuot/shared';
import {
  acceptQuest as acceptQuestLog,
  abandonQuest as abandonQuestLog,
  applyQuestEvent,
  questOffersAt,
  questMapMarks,
  questTalksAt,
  samePlace,
  questCargoTotals,
  hasQuestCargo,
  recordQuestCrash,
  type QuestEvent,
  type QuestAction,
  type ApplyChoiceResult,
} from '@phuot/shared';
import { loadKeepsakes, addKeepsakes } from '../lib/keepsake-storage';
import {
  quests,
  WEAVE_KEEPSAKE_ID,
  WEAVE_PLACE_ID,
  THROW_CON_KEEPSAKE_ID,
  THROW_CON_PLACE_ID,
  THROW_CON_SEASON_ID,
  KHEN_KEEPSAKE_ID,
  KHEN_STOP_ID,
  KHEN_HOMESTAY_IDS,
  POUND_CAKE_PLACE_IDS,
  SHUTTLECOCK_PLACE_IDS,
  SHUTTLECOCK_SEASON_ID,
  HERD_EVENT_ID,
  HERD_KEEPSAKE_ID,
  BOAT_PLACE_ID,
} from '@phuot/content';
import type { QuestAcceptReason, QuestPlace, QuestReward } from '@phuot/shared';
import type { StorageResult } from '../lib/passport-storage';

export type QuestShot = { places: QuestPlace[]; poseId: string; clockMin: number };
export type QuestNotice = {
  completed: { questId: string; stepId: string }[];
  rewards: QuestReward[];
  keepsakesSaved: boolean;
};
import {
  advanceClock,
  applyBody,
  applyPassengerCrash,
  atRentalPoint,
  bikeShareOf,
  rentBikeAt,
  stepPassenger,
  stepWalker,
  STRANDED_CONSTANTS,
  TIME_SCALE,
  tandemLoadKg,
  tandemMotorbikeParams,
  tandemToSave,
  withBikeShare,
  type TandemEffect,
  type TandemSave,
} from '@phuot/shared';
import { createHudShow, stepHudShow } from '@phuot/shared';
import { getGaugesAlways } from '../hud/hud-prefs';
import { hudLevels } from '../hud/hud-status';
import { rentalPoints } from '@phuot/content';
import { RoadsideVisits } from './roadside-visit';
import { SupportRide, type SurroundingsLookup, type TandemBinding } from './tandem-session';
export type { TandemBinding } from './tandem-session';
import {
  autopilotCommand,
  AUTOPILOT_STOP_WINDOW_M,
  AUTOPILOT_ARRIVE_SPEED_MPS,
  RIDE_ROAD_HALF_WIDTH_M,
  STEER_SHOULDER_M,
  routeFrameAt,
  buildPassportCatalog,
  findArrivalStamp,
  stampKeyId,
  normalizeSaveRide,
  effectiveDifficulty,
  initTripStats,
  recordStep,
  markFinished,
  isAtFinish,
  reachedBusChoice,
  reachedLoopFinish,
  initSteerRide,
  SAVE_VERSION,
  SAVE_MAX_PENDING_EVENTS,
  applyChoice,
  applyCrash,
  applyCliffRescue,
  initEventState,
  nextEvent,
  seededWeather,
  seasonForMonth,
  saveSeasonId,
  stopPrices,
  timeOfDay,
  forecastWeather,
} from '@phuot/shared';
import type {
  SeasonId,
  StopPrices,
  PassportCatalogEntry,
  StampKey,
  Cutscene,
  CrashTier,
  SaveGame,
  Room,
  TripStats,
  Trip,
  Choice,
  EventDef,
  EventState,
  Forecast,
  Weather,
} from '@phuot/shared';
import {
  seasonById,
  seasons,
  bikes,
  items,
  packLimits,
  eventDefs,
  eventRatePerKm,
  photoOptions,
} from '@phuot/content';
import { addItem, hasItem, packTotals, useItem as consumeItem } from '@phuot/shared';
import type { Inventory, ItemId, FinalizePrepResult } from '@phuot/shared';
import type { economy, haGiangPois, RoadsideTrip } from '@phuot/content';
import {
  VISIT_MAX_KMH,
  buyMeal,
  callRescue,
  fastTravel,
  nearestPoiOn,
  upcomingPoiOn,
  poiSegmentId,
  nextStop,
  stopAt,
  refuel,
  repairAtShop,
  restBreak,
  stayOvernight,
  applyRideLimits,
  createInitialState,
  rideLimits,
  shakeSteer,
  SIM_CONSTANTS,
  rideActivity,
  simInputFromRide,
  stepSim,
} from '@phuot/shared';
import type {
  FaultId,
  Poi,
  RouteStop,
  Route,
  SimResult,
  DifficultyId,
  DifficultyParams,
  MotorbikeParams,
  RideInput,
  RideLimits,
  RideState,
  NetRideState,
  RoadNetwork,
  NetworkSegment,
  SimState,
  SimEvent,
  ObstacleKind,
  GroupActivity,
  RoadsideEventSpot,
  VisitRider,
} from '@phuot/shared';
import { useKeepsakeStore } from '../state/keepsake-store';
import { useCharacterStore } from '../state/character-store';
import { useGameStore } from '../state/game-store';
import type {
  AutopilotNotice,
  AutopilotOffReason,
  AutopilotWaiting,
  TimedSimEvent,
} from '../state/game-store';
import { writeSave } from '../lib/save-storage';
import { writeGroupSave } from '../lib/group-save-storage';
import { archiveTrip } from '../journal/store';
import { fetchWeather } from '../lib/weather';
import { roomSeasonForClock } from '../net/room-transport';
import { parseStartHour } from './start-hour';
import { PASSPORT_DEV_PARAMS, tripUrl } from './trip-url';

export const SUPPORT_FAST_FORWARD_SCALE = 4;

export const CRASH_RECOVERY_MS: Readonly<Record<CrashTier, number>> = {
  light: 3000,
  scrape: 4000,
  heavy: 6000,
};

// Giữ thời gian cứu hộ dự phòng khi content chưa có hoạt cảnh kéo xe.
export const RESCUE_SCREEN_MS = 4000;

export interface PassportSink {
  recordArrival(key: StampKey): boolean | void;
}

// Sự kiện dọc đường có trò chơi nhỏ đi kèm; chỉ những sự kiện này cần chốt ô đường.
/** The pedal closes smoothly and never quite reaches zero; below this it is let go. */
const GAS_FELT = 0.05;
const MINI_GAME_EVENT_IDS: readonly string[] = ['corn-seller', 'flat-tyre', HERD_EVENT_ID];

// Ba trò nhịp không đụng kho nên không có 'storageUnavailable'.
interface RhythmSettlement {
  status: 'success' | 'unavailable';
  rewarded: boolean;
}

interface MiniGameSettlement {
  status: 'success' | 'unavailable' | 'storageUnavailable';
  rewarded: boolean;
}

/** What the rider ran into; vehicles move, so they are not among the obstacles of the map. */
export type CrashHit = ObstacleKind | 'vehicle';

export class SimSession {
  /** Herds and vehicles around a place, supplied by the 3D world. */
  surroundings?: SurroundingsLookup | undefined;
  /** What an automatic ride stands or crawls behind right now. */
  private waitingFor: AutopilotWaiting = '';
  get autopilotWaiting(): AutopilotWaiting {
    return this.paused ? '' : this.waitingFor;
  }
  onSound?: (effect: SoundEffect) => void;
  private emitSound(effect: SoundEffect): void {
    try {
      this.onSound?.(effect);
    } catch {
      // Optional presentation listeners must never interrupt a committed action.
    }
  }
  private tandem: TandemBinding | undefined;
  private support: SupportRide | undefined;
  private supportFastForwardOn = false;
  get supportFastForward(): boolean {
    const state = this.tandem?.state();
    // Read the live binding: leaving the taxi must also clear a previously enabled toggle.
    if (state?.kind !== 'stranded' || state.status !== 'support-ride')
      this.supportFastForwardOn = false;
    return this.supportFastForwardOn;
  }
  get timeScale(): number {
    // Every other role keeps the original one-step simulation cadence.
    return this.supportFastForward ? SUPPORT_FAST_FORWARD_SCALE : 1;
  }
  setSupportFastForward(on: boolean): 'success' | 'unavailable' {
    const state = this.tandem?.state();
    if (state?.kind !== 'stranded' || state.status !== 'support-ride') {
      this.supportFastForwardOn = false;
      return 'unavailable';
    }
    this.supportFastForwardOn = on;
    this.publish(this.ride);
    return 'success';
  }
  private savedTandem: TandemSave | undefined;
  get restoredTandem(): TandemSave | undefined {
    return this.savedTandem ? structuredClone(this.savedTandem) : undefined;
  }
  get tandemRole() {
    const state = this.tandem?.state();
    return state?.kind === 'paired' ? state.role : state?.kind === 'stranded' ? 'walker' : 'solo';
  }
  setTandem(binding: TandemBinding | undefined): void {
    this.tandem = binding;
    if (!binding) {
      this.support = undefined;
      this.supportFastForwardOn = false;
    }
    this.refreshParams();
  }
  private refreshParams() {
    const state = this.tandem?.state();
    if (state?.kind !== 'stranded' || state.status !== 'support-ride')
      this.supportFastForwardOn = false;
    let base = this.baseParams;
    if (state?.kind === 'paired' && state.role === 'driver') base = tandemMotorbikeParams(base);
    if (state?.kind === 'stranded') {
      base =
        state.status === 'support-ride'
          ? (bikes.find((bike) => bike.id === 'wave')?.params ?? base)
          : {
              ...base,
              maxSpeedMps:
                state.status === 'waiting-support' || this.state.stamina === 0
                  ? 0
                  : STRANDED_CONSTANTS.walkSpeedMps,
            };
    }
    this.params = applyRideLimits(base, this.limits);
  }
  applyTandemEffect(effect: TandemEffect): void {
    if (effect.type !== 'become-driver') return;
    const bike = bikes.find((entry) => entry.id === effect.bikeId);
    if (bike) {
      this.bikeId = bike.id;
      this.baseParams = { ...bike.params };
      this.difficulty = effectiveDifficulty(this.difficulties[this.difficulty.id], bike);
    }
    if (effect.share) this.state = withBikeShare(this.state, effect.share);
    if (effect.pos) this.placeRide(effect.pos);
    this.limits = rideLimits(this.state);
    this.refreshParams();
    this.publish(this.ride);
  }
  private placeRide(pos: Pick<NetRideState, 'segmentId' | 'distM' | 'dir' | 'lateralM'>) {
    const position = { ...this.ride, ...pos, speedMps: 0 };
    const pose = this.content.network ? initSteerRide(this.content.network, position) : position;
    Object.assign(this.ride, pose);
    Object.assign(this.rideSource, pose);
  }
  partnerCrashed(tier: CrashTier): void {
    if (this.tandemRole !== 'passenger') return;
    this.questLog = recordQuestCrash(this.questLog, this.content.quests, tier);
    // The driver may ride on after this trip has ended and been put away.
    if (!this.finished) this.noteFall(tier);
    this.finish({ ok: true, state: applyPassengerCrash(this.state, tier).state });
  }
  get supportReady() {
    return this.support !== undefined && this.state.clockMin >= this.support.readyAtClockMin;
  }
  skipSupportWait(): 'success' | 'unavailable' {
    const state = this.tandem?.state();
    if (
      state?.kind !== 'stranded' ||
      state.status !== 'waiting-support' ||
      !this.support ||
      this.supportReady
    )
      return 'unavailable';
    const realDtS = ((this.support.readyAtClockMin - this.state.clockMin) * 60) / TIME_SCALE;
    // Waiting drains the idle body; restBreak would incorrectly restore stamina.
    // Apply only body and clock so the absent player's bike, fuel and money stay intact.
    const body = applyBody(
      this.state,
      {
        realDtS,
        distanceM: 0,
        speedKmh: 0,
        grade: 0,
        brake: 0,
        roadRoughness: 0,
        raining: false,
        hasRaincoat: false,
        activity: 'idle',
        loadKg: 0,
        coldStaminaMul: seasonById(this.seasonId).coldStaminaMul,
      },
      this.difficulty,
    );
    this.state = { ...body.state, clockMin: advanceClock(this.state.clockMin, realDtS) };
    this.limits = rideLimits(this.state);
    this.refreshParams();
    this.publish(this.ride);
    return 'success';
  }
  callSupport():
    | { status: 'success'; fareVnd: number; waitMin: number; rentalId: string }
    | { status: 'unavailable' | 'insufficientFunds' } {
    const state = this.tandem?.state();
    const network = this.content.network;
    if (state?.kind !== 'stranded' || state.status !== 'walking' || !network || this.support)
      return { status: 'unavailable' };
    const support = new SupportRide(network, this.ride, this.seed, this.state.clockMin);
    if (!support.plan) return { status: 'unavailable' };
    const { fareVnd, rental } = support.plan;
    if (this.state.moneyVnd < fareVnd) return { status: 'insufficientFunds' };
    this.support = support;
    this.state = { ...this.state, moneyVnd: this.state.moneyVnd - fareVnd };
    this.publish(this.ride);
    return { status: 'success', fareVnd, waitMin: support.waitMin, rentalId: rental.id };
  }
  private get canRentHere() {
    const state = this.tandem?.state();
    return (
      state?.kind === 'stranded' &&
      state.status !== 'waiting-support' &&
      atRentalPoint(this.ride, rentalPoints) !== undefined
    );
  }
  rentBikeHere(bikeId: string): 'success' | 'unavailable' | 'insufficientFunds' {
    const bike = bikes.find((bike) => bike.id === bikeId);
    if (!this.canRentHere || !bike) return 'unavailable';
    const result = rentBikeAt(this.state, bike, this.seed);
    if (!result.ok) return 'insufficientFunds';
    this.baseParams = { ...bike.params };
    this.bikeId = bike.id;
    this.difficulty = effectiveDifficulty(this.difficulties[this.difficulty.id], bike);
    this.support = undefined;
    this.supportFastForwardOn = false;
    this.finish(result);
    // A bound runtime commits the new tandem status before persisting the rental.
    if (!this.tandem) this.saveNow();
    return 'success';
  }
  busHomeHere(): 'success' | 'unavailable' {
    if (!this.canRentHere) return 'unavailable';
    this.completeTrip('bus');
    this.saveNow();
    this.publish(this.ride);
    return 'success';
  }
  autopilotOn = false;
  autopilotNotice: AutopilotNotice = null;
  autopilotOffReason: AutopilotOffReason = null;
  private laneOffsetM = 0;
  private readonly skipStopIds = new Set<string>();
  private manualKeys: { steer: number; pedal: boolean } | undefined;
  private wasManualSteer = false;
  private autopilotStep = false;
  // Arrival turns off steering automation; keep its brake until an explicit takeover/reset.
  private arrivalBrakeHeld = false;

  private captureLane() {
    const limit = RIDE_ROAD_HALF_WIDTH_M - 0.6;
    this.laneOffsetM = Math.max(-limit, Math.min(limit, this.ride.lateralM));
  }

  toggleAutopilot() {
    if (this.paused) return;
    if (this.autopilotOn) this.stopAutopilot('user');
    else if (this.difficulty.id === 'real') this.autopilotNotice = 'unavailableReal';
    else {
      this.captureLane();
      this.arrivalBrakeHeld = false;
      const stop = stopAt(this.currentStops, this.ride.distM, AUTOPILOT_STOP_WINDOW_M);
      if (stop && this.ride.speedMps < AUTOPILOT_ARRIVE_SPEED_MPS) this.skipStopIds.add(stop.id);
      this.autopilotOn = true;
      this.autopilotNotice = null;
      this.autopilotOffReason = null;
      this.wasManualSteer = false;
    }
    this.publish(this.ride);
  }

  // Raw keys distinguish a released key from RideKeyboard's smoothed tail.
  setAutopilotKeys(steer: number, pedal: boolean) {
    this.manualKeys = { steer, pedal };
    if (pedal) this.arrivalBrakeHeld = false;
    if (pedal && this.autopilotOn) {
      this.stopAutopilot('pedal');
      this.publish(this.ride);
    }
  }

  private stopAutopilot(reason: Exclude<AutopilotOffReason, null>) {
    if (!this.autopilotOn) return;
    this.autopilotOn = false;
    this.waitingFor = '';
    this.autopilotOffReason = reason;
  }

  private readonly visits = new RoadsideVisits();
  private get visitRider(): VisitRider {
    const { segmentId, distM, dir, speedMps } = this.ride;
    const role = this.tandemRole;
    return {
      segmentId,
      distM,
      dir,
      speedMps,
      brakeMps2: this.params.brakeDecelMps2,
      canStop: (role === 'solo' || role === 'driver') && this.state.fuelL > 0,
    };
  }
  // Joining a room or loading a trip changes all three, so the places are asked for every time.
  private get eventSpots(): readonly RoadsideEventSpot[] {
    const { seed, seasonId, difficulty } = this;
    return this.content.roadsideEvents?.({ seed, seasonId, difficultyId: difficulty.id }) ?? [];
  }

  /** The button of a place beside the road; pressed again on the way there, the ride goes on. */
  visitEvent() {
    if (this.paused) return;
    const here = this.visits.press(this.manualKeys?.pedal ?? false);
    if (here) this.openVisit(here);
    // Brakes that still hold after an earlier arrival would keep the bike from setting off.
    else if (this.visits.target) this.arrivalBrakeHeld = false;
    this.publish(this.ride);
  }
  private openVisit(spot: RoadsideEventSpot) {
    const event = eventDefs.find(({ id }) => id === spot.eventId);
    if (!event) return;
    this.visits.open(spot);
    this.openCard(event, spot);
    this.rideSource.speedMps = 0;
  }

  private checkAutopilot() {
    this.visits.check(this.paused ? undefined : this.visitRider);
    if (this.finished) this.arrivalBrakeHeld = false;
    if (!this.autopilotOn) return;
    if (this.activeCrash || this.activeRescue) this.stopAutopilot('crash');
    else if (this.finished) this.stopAutopilot('finished');
    else if (this.busChoice) this.stopAutopilot('tripPrompt');
    else if (this.cutscene) this.stopAutopilot('cutscene');
    else if (this.menu) this.stopAutopilot('menu');
    else if (this.paused) this.stopAutopilot('paused');
    else if (this.state.fuelL <= 0) this.stopAutopilot('fuel');
    // Same road/shoulder boundary as stepSteerRide's surface classification.
    else if (Math.abs(this.ride.lateralM) > RIDE_ROAD_HALF_WIDTH_M + STEER_SHOULDER_M)
      this.stopAutopilot('offroad');
  }

  private passport: PassportSink | undefined;
  private readonly passportCatalog: readonly PassportCatalogEntry[];
  private readonly passportEnabled: boolean;
  private readonly passportSeen = new Set<string>();

  setPassport(sink: PassportSink | undefined): void {
    this.passport = sink;
  }

  private checkPassportArrival(audible = true): void {
    if (!this.passportEnabled || this.preparing || !this.passport) return;
    const arrival = findArrivalStamp(this.passportCatalog, this.ride, this.passportSeen);
    if (arrival === undefined) return;
    const { networkId, segmentId, stopId } = arrival;
    try {
      const added = this.passport.recordArrival({ networkId, segmentId, stopId });
      this.passportSeen.add(stampKeyId(arrival));
      if (audible && added === true) this.emitSound('stamp');
    } catch {
      // Keep an unrecorded arrival eligible for retry without interrupting the ride.
    }
  }

  private readonly persistentUrl: boolean;
  private readonly groupPersistentUrl: boolean;
  group: { code: string; difficultyId: DifficultyId; seed: number } | undefined;
  get persistent() {
    return this.persistentUrl && !this.group;
  }
  get groupPersistent() {
    return this.groupPersistentUrl;
  }
  tripId = '';
  stats: TripStats;
  finished = false;
  busChoice = false;
  loopVisited = false;
  private busChoiceAnswered = false;
  endedByCliff = false;
  saveFailed = false;
  bikeId = 'wave';
  private realWeather = false;
  private debugSeasonId: SeasonId | undefined;
  private selectedSeasonId: SeasonId;
  get seasonId(): SeasonId {
    return this.selectedSeasonId;
  }
  get menuPrices(): StopPrices | undefined {
    if (!this.menu || !('osmId' in this.menu)) return undefined;
    return stopPrices(this.content.economy, seasonById(this.seasonId), {
      seed: this.seed,
      stopId: this.menu.id,
      day: timeOfDay(this.state.clockMin).day,
    });
  }
  get economy() {
    // Tại sao: giá ăn/ngủ thuộc từng điểm/ngày; trả content giữ thuộc tính thuyền không enumerable.
    return this.content.economy;
  }
  private get currentMonth(): number {
    return new Date(this.now()).getMonth() + 1;
  }
  private get seasonalDifficulty(): DifficultyParams {
    // Helper shared tự tạo SimInput; hệ số này đưa rét vào phần hao, không đổi hồi thể lực.
    return {
      ...this.difficulty,
      staminaMul: this.difficulty.staminaMul * seasonById(this.seasonId).coldStaminaMul,
    };
  }
  private sinceSaveS = 0;
  private readonly now: () => number;
  private readonly storage: {
    write(save: SaveGame): boolean;
    writeGroup?(roomCode: string, save: SaveGame): boolean;
    archive?(trip: FinishedTrip): boolean;
    loadKeepsakes?(): StorageResult<string[]>;
    addKeepsakes?(ids: readonly string[]): StorageResult<string[]>;
  };
  private readonly difficulties: Record<DifficultyId, DifficultyParams>;
  preparing: boolean;
  eventState: EventState;
  event: EventDef | undefined;
  private pendingEvents: EventDef[] = [];
  // Ô 500 m chốt khi sự kiện có trò chơi nhỏ mở ra; chỉ có nghĩa khi event đó còn mở.
  private miniGameAnchorPlaceId: string | undefined;
  forecast: Forecast | null = null;
  weatherStatus: 'off' | 'loading' | 'used' | 'fallback' = 'off';
  weather: Weather = { raining: false, fog: false };
  private forcedWeather: Weather | undefined;
  private startHour: number | undefined;
  private get fogCenterM() {
    if (this.ride.segmentId !== this.route.id) return Infinity;
    return this.route.stops.find((stop) => stop.id === 'ma-pi-leng')?.distM ?? Infinity;
  }
  private weatherAt(state = this.state) {
    return (
      this.forcedWeather ??
      (this.forecast && forecastWeather(this.forecast, state.clockMin)) ??
      seededWeather(
        this.seed,
        state.clockMin,
        this.ride.distM,
        this.fogCenterM,
        seasonById(this.seasonId),
      )
    );
  }
  private schedule(prevDistM: number, prevWeather: Weather, simEvents: SimEvent[] = []) {
    this.weather = this.weatherAt();
    const result = nextEvent(
      this.eventState,
      {
        seasonId: this.seasonId,
        prevDistM,
        nextDistM: this.ride.odometerM,
        weather: this.weather,
        prevWeather,
        simEvents,
        fogZone: Math.abs(this.ride.distM - this.fogCenterM) <= 8000,
      },
      eventDefs,
      eventRatePerKm[this.difficulty.id],
    );
    this.eventState = result.eventState;
    if (result.event) this.pendingEvents.push(result.event);
    this.showPending();
  }
  private showPending() {
    if (this.paused) return;
    const event = this.pendingEvents.shift();
    if (event) this.openCard(event, this.ride);
  }
  private openCard(event: EventDef, place: Pick<NetRideState, 'segmentId' | 'distM'>) {
    this.event = event;
    // Ô được chốt đúng lúc sự kiện mở; xe đi tiếp không được kéo ô sang chỗ khác.
    this.miniGameAnchorPlaceId = MINI_GAME_EVENT_IDS.includes(event.id)
      ? this.roadCellAt(place)
      : undefined;
    this.ride.speedMps = 0;
  }
  setForecast(forecast: Forecast | null, status: 'used' | 'fallback') {
    this.forecast = forecast;
    this.weatherStatus = status;
    this.publish(this.ride);
  }
  choose(id: string) {
    return this.chooseEvent(id);
  }
  // Ô đường 500 m của gánh ngô đang mở; đặt tên nơi để tính hạn mức thưởng mỗi ngày.
  get cornMiniGamePlaceId(): string | undefined {
    if (this.event?.id !== 'corn-seller') return undefined;
    return this.miniGameAnchorPlaceId;
  }
  private roadCellAt({
    segmentId,
    distM,
  }: Pick<NetRideState, 'segmentId' | 'distM'>): string | undefined {
    const segment = this.segments.get(segmentId);
    if (!segment) return undefined;
    // Điểm cuối đường thuộc ô cuối, không mở thêm một ô rỗng phía sau.
    const cell = Math.min(
      Math.floor(distM / ROUTE_CHUNK_LENGTH_M),
      chunkCount(segment.lengthM) - 1,
    );
    return `${segmentId}:${cell}`;
  }
  get canPlayCornMiniGame(): boolean {
    if (this.event?.id !== 'corn-seller') return false;
    const buy = availableChoices(this.event, this.state, this.inventory).find(
      (choice) => choice.id === 'buy',
    );
    return buy !== undefined && buy.locked === undefined;
  }
  settleCornMiniGame(outcome: RoundOutcome): {
    status: 'success' | 'unavailable' | 'insufficientFunds' | 'missingItem';
    rewarded: boolean;
  } {
    const placeId = this.cornMiniGamePlaceId;
    if (
      placeId === undefined ||
      outcome.gameId !== CORN_CONFIG.gameId ||
      (outcome.type === 'result' &&
        (outcome.placeId !== placeId || outcome.day !== timeOfDay(this.state.clockMin).day))
    )
      return { status: 'unavailable', rewarded: false };
    let rewarded = false;
    const status = this.chooseEvent('buy', (bought) => {
      rewarded = this.tryClaimMiniGameReward(outcome);
      return rewarded
        ? eat(bought, { satiety: 8, stamina: 5, hydration: 0, specialty: false })
        : bought;
    });
    return { status, rewarded };
  }
  get patchMiniGamePlaceId(): string | undefined {
    if (this.event?.id !== 'flat-tyre') return undefined;
    return this.miniGameAnchorPlaceId;
  }
  get canPlayPatchMiniGame(): boolean {
    if (this.event?.id !== 'flat-tyre' || !this.state.faults.includes('flatTyre')) return false;
    const patch = availableChoices(this.event, this.state, this.inventory).find(
      (choice) => choice.id === 'patch',
    );
    return patch !== undefined && patch.locked === undefined;
  }
  settlePatchMiniGame(outcome: RoundOutcome): {
    status: 'success' | 'unavailable' | 'insufficientFunds' | 'missingItem';
    rewarded: boolean;
  } {
    const placeId = this.patchMiniGamePlaceId;
    if (
      placeId === undefined ||
      !this.state.faults.includes('flatTyre') ||
      outcome.gameId !== PATCH_CONFIG.gameId ||
      (outcome.type === 'result' &&
        (outcome.placeId !== placeId || outcome.day !== timeOfDay(this.state.clockMin).day))
    )
      return { status: 'unavailable', rewarded: false };
    const faster = this.decideMiniGameReward(outcome) !== undefined;
    let rewarded = false;
    const status = this.chooseEvent(
      'patch',
      (patched) => {
        rewarded = this.tryClaimMiniGameReward(outcome);
        return patched;
      },
      // Bản sao riêng cho lượt này: catalog giữ nguyên, đồng hồ không phải tua lùi.
      faster
        ? (choice) => ({
            ...choice,
            effects: choice.effects.map((effect) =>
              effect.type === 'wait' ? { ...effect, minutes: 10 } : effect,
            ),
          })
        : undefined,
    );
    return { status, rewarded };
  }
  get weaveMiniGamePlaceId(): string | undefined {
    // POI có thể trùng id với điểm dừng, nên phải loại theo loại địa điểm.
    if (!this.menu || 'osmId' in this.menu || this.menu.id !== WEAVE_PLACE_ID) return undefined;
    return WEAVE_PLACE_ID;
  }
  settleWeaveMiniGame(outcome: RoundOutcome): MiniGameSettlement {
    return this.settleKeepsakeMiniGame(
      outcome,
      this.weaveMiniGamePlaceId,
      WEAVE_CONFIG.gameId,
      WEAVE_KEEPSAKE_ID,
    );
  }
  get throwConMiniGamePlaceId(): string | undefined {
    // Chỉ điểm dừng (không phải POI trùng id) và chỉ đúng mùa hoa đào.
    if (this.seasonId !== THROW_CON_SEASON_ID) return undefined;
    if (!this.menu || 'osmId' in this.menu || this.menu.id !== THROW_CON_PLACE_ID) return undefined;
    return THROW_CON_PLACE_ID;
  }
  settleThrowConMiniGame(outcome: RoundOutcome): MiniGameSettlement {
    return this.settleKeepsakeMiniGame(
      outcome,
      this.throwConMiniGamePlaceId,
      THROW_CON_CONFIG.gameId,
      THROW_CON_KEEPSAKE_ID,
    );
  }
  // Dùng chung cho trò thưởng kỷ vật: claim chỉ ghi sau khi kho đã nhận thật.
  private settleKeepsakeMiniGame(
    outcome: RoundOutcome,
    placeId: string | undefined,
    gameId: string,
    keepsakeId: string,
  ): MiniGameSettlement {
    if (!this.outcomeFits(outcome, placeId, gameId))
      return { status: 'unavailable', rewarded: false };
    if (!this.decideMiniGameReward(outcome)) return { status: 'success', rewarded: false };
    const granted = this.grantKeepsake(keepsakeId);
    if (granted === 'failed') return { status: 'storageUnavailable', rewarded: false };
    if (granted === 'owned') return { status: 'success', rewarded: false };
    this.tryClaimMiniGameReward(outcome);
    this.saveNow();
    return { status: 'success', rewarded: true };
  }
  // Kết quả phải đúng trò, đúng nơi đang mở và đúng ngày; skip chỉ cần đúng trò.
  private outcomeFits(
    outcome: RoundOutcome,
    placeId: string | undefined,
    gameId: string,
  ): placeId is string {
    return (
      placeId !== undefined &&
      outcome.gameId === gameId &&
      (outcome.type !== 'result' ||
        (outcome.placeId === placeId && outcome.day === timeOfDay(this.state.clockMin).day))
    );
  }
  // Chỉ ghi vào kho khi chưa có; không giữ nợ khi lỗi, kẻo autosave sau cấp kỷ vật mà không có sổ.
  private grantKeepsake(keepsakeId: string): 'granted' | 'owned' | 'failed' {
    if (!this.groupPersistent) return 'failed';
    try {
      const owned = (this.storage.loadKeepsakes ?? loadKeepsakes)();
      // Kho hỏng vẫn ghi lại được; chỉ khi không đọc được mới không đoán quyền sở hữu.
      if (!owned.ok && owned.reason === 'unavailable') return 'failed';
      if (owned.ok && owned.value.includes(keepsakeId)) return 'owned';
    } catch {
      return 'failed';
    }
    if (!this.saveKeepsakes([keepsakeId])) {
      this.pendingKeepsakes.delete(keepsakeId);
      return 'failed';
    }
    return 'granted';
  }
  // POI có thể trùng id với điểm dừng, nên chỉ nhận menu là điểm dừng (không có osmId).
  private stopMenuIn(ids: readonly string[]): string | undefined {
    const { menu } = this;
    return menu && !('osmId' in menu) && ids.includes(menu.id) ? menu.id : undefined;
  }
  get khenMiniGamePlaceId(): string | undefined {
    const { menu } = this;
    if (!menu) return undefined;
    if ('osmId' in menu) return KHEN_HOMESTAY_IDS.includes(menu.id) ? menu.id : undefined;
    return menu.id === KHEN_STOP_ID ? menu.id : undefined;
  }
  settleKhenMiniGame(outcome: RoundOutcome): RhythmSettlement & { keepsake: boolean } {
    const placeId = this.khenMiniGamePlaceId;
    if (!this.outcomeFits(outcome, placeId, KHEN_CONFIG.gameId))
      return { status: 'unavailable', rewarded: false, keepsake: false };
    if (!this.tryClaimMiniGameReward(outcome))
      return { status: 'success', rewarded: false, keepsake: false };
    // Thể lực luôn được thưởng; kho kỷ vật lỗi chỉ làm mất kỷ vật chứ không mất cả lượt.
    const keepsake = this.grantKeepsake(KHEN_KEEPSAKE_ID) === 'granted';
    this.finish({
      ok: true,
      state: eat(this.state, { satiety: 0, hydration: 0, stamina: 10, specialty: false }),
    });
    this.saveNow();
    return { status: 'success', rewarded: true, keepsake };
  }
  get poundCakeMiniGamePlaceId(): string | undefined {
    return this.stopMenuIn(POUND_CAKE_PLACE_IDS);
  }
  settlePoundCakeMiniGame(outcome: RoundOutcome): RhythmSettlement & {
    cake: 'packed' | 'eaten' | null;
  } {
    const placeId = this.poundCakeMiniGamePlaceId;
    if (!this.outcomeFits(outcome, placeId, POUND_CAKE_CONFIG.gameId))
      return { status: 'unavailable', rewarded: false, cake: null };
    if (!this.tryClaimMiniGameReward(outcome))
      return { status: 'success', rewarded: false, cake: null };
    const added = addItem(this.inventory, 'dry-food', items, this.packRoom());
    let cake: 'packed' | 'eaten';
    if (added.ok) {
      this.inventory = added.inventory;
      cake = 'packed';
      this.publish(this.ride);
    } else {
      // Hết chỗ thì ăn luôn: dùng đúng hiệu ứng gói lương khô, không đụng balo.
      const meal = consumeItem(this.state, { 'dry-food': 1 }, 'dry-food');
      if (meal.ok) this.finish(meal);
      cake = 'eaten';
    }
    this.saveNow();
    return { status: 'success', rewarded: true, cake };
  }
  get shuttlecockMiniGamePlaceId(): string | undefined {
    return this.seasonId === SHUTTLECOCK_SEASON_ID
      ? this.stopMenuIn(SHUTTLECOCK_PLACE_IDS)
      : undefined;
  }
  settleShuttlecockMiniGame(outcome: RoundOutcome): RhythmSettlement {
    const placeId = this.shuttlecockMiniGamePlaceId;
    if (!this.outcomeFits(outcome, placeId, SHUTTLECOCK_CONFIG.gameId))
      return { status: 'unavailable', rewarded: false };
    if (!this.tryClaimMiniGameReward(outcome)) return { status: 'success', rewarded: false };
    this.saveNow();
    return { status: 'success', rewarded: true };
  }
  get herdMiniGamePlaceId(): string | undefined {
    return this.event?.id === HERD_EVENT_ID ? this.miniGameAnchorPlaceId : undefined;
  }
  settleHerdMiniGame(outcome: RoundOutcome): RhythmSettlement & { keepsake: boolean } {
    const placeId = this.herdMiniGamePlaceId;
    if (!this.outcomeFits(outcome, placeId, HERD_CONFIG.gameId))
      return { status: 'unavailable', rewarded: false, keepsake: false };
    let rewarded = false;
    let keepsake = false;
    const status = this.chooseEvent('cho', (waited) => {
      rewarded = this.tryClaimMiniGameReward(outcome);
      if (!rewarded) return waited;
      // Bát nước mời luôn có; kho kỷ vật lỗi chỉ làm mất chiếc chuông chứ không mất cả lượt.
      keepsake = this.grantKeepsake(HERD_KEEPSAKE_ID) === 'granted';
      return eat(waited, { satiety: 0, hydration: 15, stamina: 0, specialty: false });
    });
    return { status: status === 'success' ? 'success' : 'unavailable', rewarded, keepsake };
  }
  get boatMiniGamePlaceId(): string | undefined {
    return this.stopMenuIn([BOAT_PLACE_ID]);
  }
  get canPlayBoatMiniGame(): boolean {
    return (
      this.boatMiniGamePlaceId !== undefined &&
      this.state.moneyVnd >= this.content.economy.nhoQueBoatVnd
    );
  }
  // Tự chèo vẫn là một chuyến thuyền: bỏ qua hay chơi dở đều đi trọn chuyến như bấm nút thường.
  // photoReady false: máy không chụp được ảnh, nên không ghi sổ để hôm nay còn chơi lại lấy ảnh.
  settleBoatMiniGame(
    outcome: RoundOutcome,
    photoReady = true,
  ): {
    status: 'success' | 'unavailable' | 'insufficientFunds';
    rewarded: boolean;
  } {
    const placeId = this.boatMiniGamePlaceId;
    if (!this.outcomeFits(outcome, placeId, BOAT_CONFIG.gameId))
      return { status: 'unavailable', rewarded: false };
    if (!this.canPlayBoatMiniGame) return { status: 'insufficientFunds', rewarded: false };
    if (this.boat() !== 'success') return { status: 'unavailable', rewarded: false };
    const rewarded = photoReady && this.tryClaimMiniGameReward(outcome);
    this.saveNow();
    return { status: 'success', rewarded };
  }
  get tripTitles(): readonly string[] {
    return miniGameTitles(this.miniGameClaims);
  }
  // Chỗ còn trống trong balo sau khi trừ hàng nhiệm vụ đang chở.
  private packRoom() {
    const cargo = questCargoTotals(this.questLog, this.content.quests).pack;
    return {
      volumeL: Math.max(0, packLimits.volumeL - cargo.volumeL),
      weightKg: Math.max(0, packLimits.weightKg - cargo.weightKg),
    };
  }
  private chooseEvent(
    id: string,
    afterChoice?: (state: SimState) => SimState,
    adjust?: (choice: Choice) => Choice,
  ) {
    const found = this.event?.choices.find((entry) => entry.id === id);
    if (!found) return 'unavailable';
    const choice = adjust ? adjust(found) : found;
    const result = applyChoice(
      this.state,
      this.inventory,
      choice,
      this.seasonalDifficulty,
      items,
      this.packRoom(),
    );
    if (!result.ok) return result.reason;
    this.visits.close(found);
    this.event = undefined;
    this.miniGameAnchorPlaceId = undefined;
    this.inventory = result.inventory;
    // Phần thưởng phải vào state trước finish để mua và thưởng cùng nằm trong một lần lưu.
    this.finish(afterChoice ? { ...result, state: afterChoice(result.state) } : result);
    this.saveNow();
    return 'success' as const;
  }
  boat() {
    if (this.menu?.id !== 'ma-pi-leng' || 'osmId' in this.menu) return 'unavailable';
    const choice: Choice = {
      id: 'boat',
      effects: [
        { type: 'money', delta: -this.content.economy.nhoQueBoatVnd },
        { type: 'wait', minutes: 180, activity: 'resting' },
        { type: 'hydration', delta: -10 },
      ],
    };
    return this.finishQuestAction(() => {
      const result = applyChoice(
        this.state,
        this.inventory,
        choice,
        this.seasonalDifficulty,
        items,
        packLimits,
      );
      if (result.ok) this.inventory = result.inventory;
      return result;
    }, 'boat');
  }

  get mountedPhotoPose() {
    return this.content.photoOptions.poses.find((pose) => pose.stance === 'mounted')!;
  }
  activeCrash:
    | {
        tier: CrashTier;
        newFault: FaultId | null;
        startedAtMs: number;
        hit: CrashHit | null;
      }
    | undefined;
  crash(impactKmh: number, hit?: CrashHit): boolean {
    if (this.paused || !Number.isFinite(impactKmh) || impactKmh < 0) return false;
    const result = applyCrash(this.state, impactKmh, this.difficulty);
    this.questLog = recordQuestCrash(this.questLog, this.content.quests, result.tier);
    this.noteFall(result.tier);
    this.activeCrash = {
      tier: result.tier,
      newFault: result.newFault,
      startedAtMs: performance.now(),
      hit: hit ?? null,
    };
    this.stopForRecovery();
    const events: SimEvent[] = result.newFault
      ? [{ type: 'breakdown', fault: result.newFault }]
      : [];
    this.recentEvents = this.recentEvents
      .concat(events.map((event) => ({ event, clockMin: result.state.clockMin })))
      .slice(-5);
    // Pause before scheduling so fault events wait until the bike is upright.
    this.finish({ ok: true, state: result.state }, this.ride.odometerM, this.weather, events);
    this.saveNow();
    this.emitSound('crash');
    return true;
  }
  endCrash() {
    if (!this.activeCrash) return;
    this.activeCrash = undefined;
    this.showPending();
    this.publish(this.ride);
  }
  private stopForRecovery() {
    this.arrivalBrakeHeld = false;
    // Cả ngã xe và rơi vực phải dừng cả hai bản vị trí, tránh giữ ga khi hồi phục.
    this.ride.speedMps = this.rideSource.speedMps = 0;
    this.input.throttle = this.input.brake = this.input.steer = 0;
  }
  activeRescue:
    { paidVnd: number; minutes: number; startedAtMs: number; cutscene: boolean } | undefined;
  cliffFall(rules: { minutes: number; priceVnd: number }): {
    tripOver: boolean;
    paidVnd: number;
  } | null {
    if (this.paused) return null;
    const result = applyCliffRescue(this.state, this.difficulty, rules);
    this.questLog = recordQuestCrash(this.questLog, this.content.quests, 'heavy');
    this.noteFall('cliff');
    this.activeRescue = {
      paidVnd: result.paidVnd,
      minutes: rules.minutes,
      startedAtMs: performance.now(),
      cutscene: false,
    };
    this.stopForRecovery();
    if (result.tripOver) {
      this.finished = true;
      this.endedByCliff = true;
      this.stats = markFinished(this.stats);
    }
    // Đặt trạng thái cứu hộ trước finish để sự kiện chờ tới khi cứu hộ xong.
    this.finish({ ok: true, state: result.state });
    this.saveNow();
    // Rescue already pauses the session; presentation starts only after its result is saved.
    this.activeRescue.cutscene = this.content.cutscenes.some((entry) => entry.id === 'keo-xe');
    if (this.activeRescue.cutscene) this.startCutscene('keo-xe');
    this.emitSound('crash');
    return { tripOver: result.tripOver, paidVnd: result.paidVnd };
  }
  endRescue() {
    if (!this.activeRescue) return;
    if (this.activeRescue.cutscene) this.cutscene = undefined;
    this.activeRescue = undefined;
    this.showPending();
    this.publish(this.ride);
  }
  cutscene: { definition: Cutscene; startedAtMs: number; subtitleKeys: string[] } | undefined;
  private pendingCutscenes: string[] = [];
  private queueCutscene(id: string) {
    // Presentation waits for the panel to close; the action has already applied its simulation result.
    // Repeated actions in one panel share a scene, while each new visit can enqueue it again.
    if (!this.pendingCutscenes.includes(id)) this.pendingCutscenes.push(id);
  }
  private showNextCutscene() {
    if (this.paused) return false;
    while (this.pendingCutscenes.length) {
      const id = this.pendingCutscenes.shift();
      if (id && this.startCutscene(id)) return true;
    }
    return false;
  }
  playCutscene(id: string): boolean {
    if (this.paused) return false;
    return this.startCutscene(id);
  }
  private startCutscene(id: string): boolean {
    const definition = this.content.cutscenes.find((entry) => entry.id === id);
    if (!definition) return false;
    this.cutscene = { definition, startedAtMs: performance.now(), subtitleKeys: [] };
    this.input.throttle = this.input.brake = this.input.steer = 0;
    this.publish(this.ride);
    return true;
  }
  setCutsceneSubtitles(keys: string[]) {
    const active = this.cutscene;
    if (
      !active ||
      (active.subtitleKeys.length === keys.length &&
        active.subtitleKeys.every((key, index) => key === keys[index]))
    )
      return;
    this.cutscene = { ...active, subtitleKeys: keys };
    this.publish(this.ride);
  }
  endCutscene() {
    if (!this.cutscene) return;
    this.cutscene = undefined;
    if (this.activeRescue?.cutscene) {
      this.endRescue();
      return;
    }
    if (!this.showNextCutscene()) this.showPending();
    this.publish(this.ride);
  }
  photo: { poseId: string } | undefined;
  enterPhoto() {
    if (this.paused) return;
    this.photo = { poseId: this.mountedPhotoPose.id };
    this.input.throttle = this.input.brake = this.input.steer = 0;
    this.publish(this.ride);
  }
  exitPhoto() {
    if (!this.photo) return;
    this.photo = undefined;
    this.showPending();
    this.publish(this.ride);
  }
  // World injects the live group lock so panel and keyboard share this guard.
  photoPoseLocked: () => boolean = () => false;
  setPhotoPose(id: string) {
    if (this.photoPoseLocked()) return;
    if (!this.photo || !this.content.photoOptions.poses.some((pose) => pose.id === id)) return;
    this.photo = { poseId: id };
    this.publish(this.ride);
  }
  backpack = false;
  inventory: Inventory = {};
  private tripSeed: number;
  get seed() {
    return this.tripSeed;
  }
  private readonly hudOverlays = new Set<'menu' | 'map' | 'quests' | 'minigame'>();
  get miniGameOpen() {
    return this.hudOverlays.has('minigame');
  }
  setHudOverlay(id: 'menu' | 'map' | 'quests' | 'minigame', open: boolean) {
    if (this.hudOverlays.has(id) === open) return;
    if (open) this.hudOverlays.add(id);
    else this.hudOverlays.delete(id);
    // Match the backpack: stop only this rider, and never restore stale momentum.
    if (open) this.ride.speedMps = this.rideSource.speedMps = 0;
    this.publish(this.ride);
  }
  get paused() {
    return this.hudOverlays.size > 0 || this.pausedExceptHudOverlay;
  }
  // HUD actions must remain available inside the overlay that presents them.
  get pausedExceptHudOverlay() {
    return (
      this.finished ||
      this.busChoice ||
      this.preparing ||
      this.backpack ||
      Boolean(this.menu) ||
      Boolean(this.event) ||
      Boolean(this.cutscene) ||
      Boolean(this.activeCrash) ||
      Boolean(this.activeRescue) ||
      Boolean(this.photo)
    );
  }
  // Share the activity precedence with the sync protocol instead of duplicating it here.
  get groupActivity(): { activity: GroupActivity; crashTier?: CrashTier } {
    const tandem = this.tandem?.state();
    if (tandem?.kind === 'stranded') return { activity: tandem.status };
    return rideActivity({
      finished: this.finished,
      crashTier: this.activeCrash?.tier ?? null,
      rescue: Boolean(this.activeRescue),
      cutsceneActivity: this.cutscene?.definition.groupActivity ?? null,
      cutscene: Boolean(this.cutscene),
      photo: Boolean(this.photo),
      // HUD overlays pause only the local rider without changing group broadcasts.
      paused: this.pausedExceptHudOverlay,
    });
  }
  menu: Poi | RouteStop | undefined;
  get rideState(): NetRideState {
    return this.ride;
  }
  private ride: NetRideState;
  private rideSource: RideState;
  private readonly segments: Map<string, NetworkSegment>;
  private readonly poisBySegment = new Map<string, Poi[]>();

  private networkRide(ride: RideState | NetRideState): NetRideState {
    if ('segmentId' in ride) return ride;
    // Route-only callers retain their existing mutable position and save format.
    return { ...ride, segmentId: this.route.id, dir: 1, odometerM: ride.distM };
  }

  private get currentStops() {
    return this.segments.get(this.ride.segmentId)?.stops ?? [];
  }

  private validSavePosition(save: SaveGame): boolean {
    const ride = normalizeSaveRide(save.ride, this.route.id);
    const segment = this.segments.get(ride.segmentId);
    return Boolean(segment && ride.distM >= 0 && ride.distM <= segment.lengthM);
  }
  questLog: QuestLog = createQuestLog();
  questNotice: QuestNotice | null = null;
  private miniGameClaims: readonly RewardClaim[] = [];

  // tại sao: không tự lưu, để caller áp hiệu ứng thưởng rồi lưu một lần cùng với sổ.
  tryClaimMiniGameReward(outcome: RoundOutcome): boolean {
    const claimed = this.decideMiniGameReward(outcome);
    if (!claimed) return false;
    this.miniGameClaims = claimed;
    return true;
  }
  // Chỉ xét, không ghi: trả về sổ mới nếu lượt này được thưởng.
  private decideMiniGameReward(outcome: RoundOutcome): readonly RewardClaim[] | undefined {
    if (outcome.type !== 'result') return undefined;
    const { gameId, placeId, day } = outcome;
    // Một claim sai lọt vào sổ sẽ làm mọi lần lưu sau đó thất bại.
    if (!RewardClaimSchema.safeParse({ gameId, placeId, day }).success) return undefined;
    const { grant, claimed } = decideReward(this.miniGameClaims, outcome);
    return grant ? claimed : undefined;
  }
  private readonly pendingKeepsakes = new Set<string>();

  private questPlace(target: Poi | RouteStop | undefined): QuestPlace | undefined {
    if (!target) return undefined;
    return {
      kind: 'osmId' in target ? 'poi' : 'stop',
      segmentId:
        'osmId' in target
          ? poiSegmentId(target, this.route.id)
          : ([...this.segments.values()].find((segment) => segment.stops.includes(target))?.id ??
            this.ride.segmentId),
      id: target.id,
    };
  }

  get questTargetIds(): string[] {
    const place = this.questPlace(this.menu);
    return place
      ? (questMapMarks(this.content.quests, this.questLog, this.seasonId).find(
          (mark) => mark.kind === 'target' && samePlace(mark.place, place),
        )?.questIds ?? [])
      : [];
  }

  get questTalks(): { questId: string; stepId: string }[] {
    const place = this.questPlace(this.menu);
    return place && !this.preparing && !this.finished
      ? questTalksAt(this.content.quests, this.questLog, place, this.state.clockMin)
      : [];
  }

  questMark(target: Poi | RouteStop): 'target' | 'offer' | null {
    const place = this.questPlace(target);
    return place
      ? (questMapMarks(this.content.quests, this.questLog, this.seasonId).find((mark) =>
          samePlace(mark.place, place),
        )?.kind ?? null)
      : null;
  }

  get questOffers(): Quest[] {
    const place = this.questPlace(this.menu);
    return place ? questOffersAt(this.content.quests, this.questLog, place, this.seasonId) : [];
  }
  // Một đường duy nhất cho nút nhận thường và nhận sau mini-game: luật nhận không chép lại.
  private acceptQuestWith(
    id: string,
    bonus?: readonly RewardClaim[],
  ): 'success' | 'unavailable' | QuestAcceptReason {
    const attempt = this.tryAcceptQuest(id, bonus === undefined ? undefined : PACKING_BONUS_VND);
    if (attempt === undefined) return 'unavailable';
    if (!attempt.result.ok) return attempt.result.reason;
    this.questLog = attempt.result.log;
    // Sổ claim và bonus nằm trong cùng một lần lưu.
    if (bonus !== undefined) this.miniGameClaims = bonus;
    this.saveNow();
    this.publish(this.ride);
    return 'success';
  }
  private tryAcceptQuest(id: string, packingBonusVnd?: number) {
    const place = this.questPlace(this.menu);
    const quest = this.content.quests.find((entry) => entry.id === id);
    if (!place || !quest || this.preparing || this.finished) return undefined;
    const result = acceptQuestLog(this.questLog, quest, {
      quests: this.content.quests,
      place,
      seasonId: this.seasonId,
      pack: packTotals(this.inventory, items),
      limits: packLimits,
      riders: this.tandemRole === 'driver' || this.tandemRole === 'passenger' ? 2 : 1,
      ...(packingBonusVnd === undefined ? {} : { packingBonusVnd }),
    });
    return { quest, result };
  }
  acceptQuest(id: string): 'success' | 'unavailable' | QuestAcceptReason {
    return this.acceptQuestWith(id);
  }
  canPlayPackingMiniGame(id: string): boolean {
    const attempt = this.tryAcceptQuest(id);
    return (
      attempt !== undefined && attempt.result.ok && questPackingCargo(attempt.quest).length > 0
    );
  }
  settlePackingMiniGame(
    id: string,
    outcome: RoundOutcome,
  ): { status: 'success' | 'unavailable' | QuestAcceptReason; rewarded: boolean } {
    const quest = this.content.quests.find((entry) => entry.id === id);
    if (
      quest === undefined ||
      questPackingCargo(quest).length === 0 ||
      outcome.gameId !== PACKING_CONFIG.gameId ||
      (outcome.type === 'result' &&
        (outcome.placeId !== quest.giver.id || outcome.day !== timeOfDay(this.state.clockMin).day))
    )
      return { status: 'unavailable', rewarded: false };
    const claimed = this.decideMiniGameReward(outcome);
    const status = this.acceptQuestWith(id, claimed);
    return { status, rewarded: status === 'success' && claimed !== undefined };
  }
  abandonQuest(id: string): 'success' | 'unavailable' {
    if (
      this.preparing ||
      this.finished ||
      !this.questLog.active.some((entry) => entry.questId === id)
    )
      return 'unavailable';
    this.questLog = abandonQuestLog(this.questLog, id);
    this.saveNow();
    this.publish(this.ride);
    return 'success';
  }
  talkQuest(): 'success' | 'unavailable' {
    const place = this.questPlace(this.menu);
    if (!place || !this.applyQuestProgress({ type: 'talk', place }, this.state.clockMin))
      return 'unavailable';
    this.saveNow(false);
    this.publish(this.ride);
    return 'success';
  }
  questShot(poseId: string): QuestShot | undefined {
    const stop = stopAt(this.currentStops, this.ride.distM);
    const poi = nearestPoiOn(
      this.poisBySegment.get(this.ride.segmentId) ?? [],
      this.ride,
      this.route.id,
      120,
    );
    const places = [stop, poi].flatMap((target) => {
      const place = this.questPlace(target);
      return place ? [place] : [];
    });
    return places.length ? { places, poseId, clockMin: this.state.clockMin } : undefined;
  }
  recordQuestShot(shot: QuestShot): void {
    for (const place of shot.places) {
      if (this.applyQuestProgress({ type: 'photo', place, poseId: shot.poseId }, shot.clockMin)) {
        this.saveNow(false);
        this.publish(this.ride);
        break;
      }
    }
  }
  dismissQuestNotice(): void {
    this.questNotice = null;
    this.publish(this.ride);
  }

  private applyQuestProgress(event: QuestEvent, clockMin: number): boolean {
    if (this.preparing || this.finished) return false;
    const owned = this.groupPersistent
      ? (this.storage.loadKeepsakes ?? loadKeepsakes)()
      : undefined;
    const result = applyQuestEvent(this.questLog, event, {
      quests: this.content.quests,
      clockMin,
      ownedKeepsakeIds: owned?.ok ? owned.value : [],
    });
    if (!result.completed.length) return false;
    this.questLog = result.log;
    this.state = {
      ...this.state,
      moneyVnd:
        this.state.moneyVnd + result.rewards.reduce((sum, reward) => sum + reward.moneyVnd, 0),
    };
    const ids = result.rewards.flatMap((reward) => reward.keepsakeIds);
    const saved = this.saveKeepsakes(ids);
    this.questNotice = {
      completed: [...(this.questNotice?.completed ?? []), ...result.completed],
      rewards: [...(this.questNotice?.rewards ?? []), ...result.rewards],
      keepsakesSaved: (this.questNotice?.keepsakesSaved ?? true) && saved,
    };
    this.emitSound('quest');
    return true;
  }

  private saveKeepsakes(ids: readonly string[]): boolean {
    if (!ids.length) return true;
    if (!this.groupPersistent) return false;
    for (const id of ids) this.pendingKeepsakes.add(id);
    try {
      if (!(this.storage.addKeepsakes ?? addKeepsakes)(ids).ok) return false;
    } catch {
      // Keep debt without letting a storage failure cancel the trip save.
      return false;
    }
    for (const id of ids) this.pendingKeepsakes.delete(id);
    useKeepsakeStore.getState().earned(ids);
    return true;
  }

  private retryKeepsakes(): void {
    if (!this.pendingKeepsakes.size) return;
    const owned = (this.storage.loadKeepsakes ?? loadKeepsakes)();
    // Unreadable ownership is unknown: earning again would re-wear what the player took off.
    if (!owned.ok && owned.reason === 'unavailable') return;
    if (owned.ok) for (const id of owned.value) this.pendingKeepsakes.delete(id);
    this.saveKeepsakes([...this.pendingKeepsakes]);
  }

  private finishQuestAction(
    run: () => SimResult | ApplyChoiceResult,
    action: QuestAction,
    mealId?: string,
    saveAlways = false,
  ): string {
    const place = this.questPlace(this.menu);
    const clockMin = this.state.clockMin;
    const result = run();
    if (!result.ok) return result.reason;
    return this.finish(result, this.ride.odometerM, this.weather, [], {
      event: place ? { type: 'do', place, action, ...(mealId ? { mealId } : {}) } : undefined,
      clockMin,
      saveAlways,
    });
  }

  readonly content: {
    quests: readonly Quest[];
    economy: typeof economy;
    haGiangPois: typeof haGiangPois;
    photoOptions: typeof photoOptions;
    cutscenes: readonly Cutscene[];
    mealCutscenes?: Readonly<Record<string, string>>;
    network?: RoadNetwork;
    trip?: Trip;
    /** Where events wait beside the road on a trip; a road without it has none. */
    roadsideEvents?: (trip: RoadsideTrip) => readonly RoadsideEventSpot[];
  };
  readonly route: Route;
  state: SimState;
  limits: RideLimits;
  params: MotorbikeParams;
  difficulty: DifficultyParams;
  private baseParams: MotorbikeParams;
  private elapsedS = 0;
  private sincePublishS = 0;
  /** What the ride screen shows now. It only steps with the ride, so a pause changes nothing. */
  private hudShow = createHudShow();
  private recentEvents: TimedSimEvent[] = [];
  private readonly input: RideInput = { throttle: 0, brake: 0, steer: 0 };

  constructor(
    baseParams: MotorbikeParams,
    difficulties: Record<DifficultyId, DifficultyParams>,
    query: URLSearchParams,
    ride: RideState | NetRideState,
    content: {
      quests?: readonly Quest[];
      economy: typeof economy;
      haGiangPois: typeof haGiangPois;
      photoOptions?: typeof photoOptions;
      cutscenes?: readonly Cutscene[];
      mealCutscenes?: Readonly<Record<string, string>>;
      network?: RoadNetwork;
      trip?: Trip;
      roadsideEvents?: (trip: RoadsideTrip) => readonly RoadsideEventSpot[];
    },
    route: Route,
    storage: {
      write(save: SaveGame): boolean;
      writeGroup?(roomCode: string, save: SaveGame): boolean;
      archive?(trip: FinishedTrip): boolean;
      loadKeepsakes?(): StorageResult<string[]>;
      addKeepsakes?(ids: readonly string[]): StorageResult<string[]>;
    } = {
      write: writeSave,
      writeGroup: (code, save) => writeGroupSave({ version: 1, roomCode: code, save }),
      archive: archiveTrip,
    },
    now: () => number = () => Date.now(),
  ) {
    this.debugSeasonId = seasons.find((season) => season.id === query.get('season'))?.id;
    this.now = now;
    // URL có ?season= không đọc save nên mùa debug là mùa ban đầu của chuyến solo trực tiếp (?km=).
    this.selectedSeasonId = this.debugSeasonId ?? seasonForMonth(this.currentMonth);
    this.storage = storage;
    this.difficulties = difficulties;
    const url = tripUrl(query);
    this.groupPersistentUrl = url.groupPersistent;
    this.persistentUrl = url.persistent;
    this.content = {
      ...content,
      quests: content.quests ?? quests,
      photoOptions: content.photoOptions ?? photoOptions,
      cutscenes: content.cutscenes ?? [],
    };
    this.route = route;
    this.passportEnabled = !PASSPORT_DEV_PARAMS.some((key) => query.has(key));
    this.passportCatalog = buildPassportCatalog(
      content.network ?? { id: route.id, segments: [route] },
    );
    this.segments = new Map(
      (content.network?.segments ?? [route]).map((segment) => [segment.id, segment]),
    );
    // Index once: publish runs at 10 Hz and only needs POIs on the current segment.
    for (const poi of content.haGiangPois.pois) {
      const id = poiSegmentId(poi, route.id);
      const bucket = this.poisBySegment.get(id);
      if (bucket) bucket.push(poi);
      else this.poisBySegment.set(id, [poi]);
    }
    this.rideSource = ride;
    this.ride = this.networkRide(ride);
    this.loopVisited = Boolean(
      content.trip && content.network && this.ride.segmentId === content.trip.loopSegmentId,
    );
    this.baseParams = baseParams;
    const id = query.get('difficulty');
    this.difficulty = difficulties[id === 'relaxed' || id === 'real' ? id : 'phuot'];
    this.preparing = url.preparing;
    const seed = Number(
      query.get('seed') ??
        (this.preparing
          ? (globalThis.crypto?.getRandomValues?.(new Uint32Array(1))[0] ??
            Math.floor(Math.random() * 0x100000000))
          : 1),
    );
    this.tripSeed = Number.isSafeInteger(seed) ? seed : 1;
    this.startHour = parseStartHour(query.get('hour'));
    const weather = query.get('weather');
    if (weather === 'clear' || weather === 'rain' || weather === 'fog')
      this.forcedWeather = { raining: weather === 'rain', fog: weather === 'fog' };
    ({
      eventState: this.eventState,
      state: this.state,
      stats: this.stats,
      limits: this.limits,
      params: this.params,
      weather: this.weather,
    } = this.initialState(query.get('fuel')));
    const forced = eventDefs.find((entry) => entry.id === query.get('event'));
    if (forced) {
      this.pendingEvents.push(forced);
      this.eventState.counts[forced.id] = 1;
      this.eventState.lastEventM = this.ride.odometerM;
      if (forced.trigger.kind === 'fogZone') this.eventState.fogSeen = true;
    }
    this.showPending();
    this.publish(this.ride);
  }

  private initialState(fuel: string | null = null) {
    // Share preparation defaults so entering a room cannot drift from a fresh solo trip.
    const state = createInitialState(this.difficulty, this.seed, 6);
    if (this.startHour !== undefined) state.clockMin = this.startHour * 60;
    state.moneyVnd -= bikes.find((bike) => bike.id === 'wave')!.rentalVnd;
    // Keep the dev override before deriving limits, so out-of-fuel previews stay consistent.
    if (fuel !== null && fuel.trim() !== '' && Number.isFinite(Number(fuel))) {
      state.fuelL = Math.max(0, Math.min(SIM_CONSTANTS.tankL, Number(fuel)));
    }
    const limits = rideLimits(state);
    return {
      state,
      eventState: initEventState(this.seed),
      stats: initTripStats(state.clockMin),
      limits,
      params: applyRideLimits(this.baseParams, limits),
      weather: this.weatherAt(state),
    };
  }

  enterGroup(room: Room): boolean {
    if (!this.preparing || this.tripId) return false;
    this.group = { code: room.code, difficultyId: room.difficultyId, seed: room.seed };
    this.selectedSeasonId = room.seasonId ?? roomSeasonForClock(this.now);
    this.tripSeed = room.seed;
    this.difficulty = this.difficulties[room.difficultyId];
    this.visits.reset();
    this.event = undefined;
    this.miniGameAnchorPlaceId = undefined;
    this.pendingEvents = [];
    ({
      eventState: this.eventState,
      state: this.state,
      stats: this.stats,
      limits: this.limits,
      params: this.params,
      weather: this.weather,
    } = this.initialState());
    this.publish(this.ride);
    return true;
  }

  startPrepared(
    result: Extract<FinalizePrepResult, { ok: true }>,
    options: {
      bikeId?: string;
      realWeather?: boolean;
      seasonId?: SeasonId;
      /** Minute of the day, 0 to 1439. A group always leaves together, at the default hour. */
      startClockMin?: number;
    } = {},
  ) {
    if (!this.preparing) return;
    this.retryKeepsakes();
    this.pendingKeepsakes.clear();
    // Mùa của phòng là quyết định chung, không bị lựa chọn cá nhân ghi đè khi chuẩn bị xong.
    // Debug chỉ là mặc định cho chuyến solo mới; lựa chọn rõ ràng của người chơi thắng.
    if (!this.group)
      this.selectedSeasonId =
        options.seasonId ?? this.debugSeasonId ?? seasonForMonth(this.currentMonth);
    this.arrivalBrakeHeld = false;
    this.visits.reset();
    this.questLog = createQuestLog();
    this.miniGameClaims = [];
    this.questNotice = null;
    this.state = result.state;
    const clockMin = options.startClockMin;
    if (this.startHour !== undefined) this.state.clockMin = this.startHour * 60;
    else if (!this.group && clockMin !== undefined && clockMin >= 0 && clockMin <= 1439) {
      this.state.clockMin = Math.round(clockMin);
      // Thời tiết đang giữ là của 7 giờ sáng; để nguyên thì vừa đi đã báo nhầm "trời đổ mưa".
      this.weather = this.weatherAt();
    }
    this.inventory = result.inventory;
    this.difficulty = result.difficulty;
    this.baseParams = result.params;
    this.bikeId = options.bikeId ?? 'wave';
    this.realWeather = options.realWeather ?? false;
    this.tripId =
      globalThis.crypto?.randomUUID?.() ??
      `trip-${this.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    this.stats = initTripStats(this.state.clockMin);
    this.preparing = false;
    this.checkPassportArrival();
    this.finish({ ok: true, state: this.state });
    this.saveNow();
  }

  toSave(now = this.now()): SaveGame {
    // Copy nested state so a later simulation step cannot mutate an exported snapshot.
    const tandem = this.tandem ? tandemToSave(this.tandem.state()) : undefined;
    if (
      tandem &&
      (tandem.status === 'waiting-support' || tandem.status === 'support-ride') &&
      this.support?.plan
    )
      tandem.support = {
        rentalId: this.support.plan.rental.id,
        readyAtClockMin: this.support.readyAtClockMin,
      };
    return structuredClone({
      version: SAVE_VERSION,
      savedAt: now,
      ...(this.questLog.active.length || this.questLog.doneIds.length
        ? { quests: this.questLog }
        : {}),
      ...(this.miniGameClaims.length
        ? { miniGameClaims: this.miniGameClaims.map((claim) => ({ ...claim })) }
        : {}),
      ...(tandem ? { tandem } : {}),
      tripId: this.tripId,
      seed: this.seed,
      seasonId: this.seasonId,
      difficultyId: this.difficulty.id,
      bikeId: this.bikeId,
      character: useCharacterStore.getState().look,
      realWeather: this.realWeather,
      sim: this.state,
      ride: {
        distM: this.ride.distM,
        lateralM: this.ride.lateralM,
        ...(this.content.trip && this.content.network ? { loopVisited: this.loopVisited } : {}),
        ...(this.content.network
          ? {
              segmentId: this.ride.segmentId,
              dir: this.ride.dir,
              odometerM: this.ride.odometerM,
            }
          : {}),
      },
      inventory: this.inventory,
      eventState: this.eventState,
      ...(this.visits.saved.length ? { usedEventSpotIds: [...this.visits.saved] } : {}),
      // The card of a place is opened there again; in the save it could be used a second time.
      pendingEventIds: [
        ...(this.event && !this.visits.cardOpen ? [this.event] : []),
        ...this.pendingEvents,
      ]
        .slice(0, SAVE_MAX_PENDING_EVENTS)
        .map((event) => event.id),
      stats: this.stats,
    });
  }

  resume(save: SaveGame): 'success' | 'unavailable' {
    const bike = bikes.find((entry) => entry.id === save.bikeId);
    if (
      !this.persistent ||
      !this.preparing ||
      save.stats.finished ||
      !bike ||
      !this.validSavePosition(save)
    )
      return 'unavailable';
    this.restoreSave(save, bike);
    this.checkPassportArrival(false);
    return 'success';
  }

  resumeGroup(room: Room, save: SaveGame): 'success' | 'unavailable' {
    const bike = bikes.find((entry) => entry.id === save.bikeId);
    // Validate before changing the room or simulation so a refused rejoin leaves preparation intact.
    if (
      !this.groupPersistent ||
      !this.preparing ||
      this.tripId ||
      save.seed !== room.seed ||
      save.difficultyId !== room.difficultyId ||
      (save.seasonId !== undefined &&
        save.seasonId !== (room.seasonId ?? roomSeasonForClock(this.now))) ||
      save.stats.finished ||
      !bike ||
      !this.validSavePosition(save)
    )
      return 'unavailable';
    this.group = { code: room.code, difficultyId: room.difficultyId, seed: room.seed };
    this.restoreSave({ ...save, seasonId: room.seasonId ?? roomSeasonForClock(this.now) }, bike);
    this.checkPassportArrival(false);
    return 'success';
  }

  private restoreSave(save: SaveGame, bike: (typeof bikes)[number]): void {
    // Both resume paths restore the same snapshot and derived values without writing a new save.
    this.arrivalBrakeHeld = false;
    const snapshot = structuredClone(save);
    this.visits.reset(snapshot.usedEventSpotIds);
    this.questNotice = null;
    this.miniGameClaims = snapshot.miniGameClaims ?? [];
    this.questLog = reconcileQuestLog(snapshot.quests ?? createQuestLog(), this.content.quests);
    this.pendingKeepsakes.clear();
    if (this.groupPersistent) {
      const ids = new Set(
        this.content.quests
          .filter((quest) => this.questLog.doneIds.includes(quest.id))
          .flatMap((quest) => quest.keepsakeIds),
      );
      for (const id of ids) this.pendingKeepsakes.add(id);
      this.retryKeepsakes();
    }
    // The current device choice wins, even when continuing an older trip (solo or group).
    const character = useCharacterStore.getState();
    if (!character.hasLocalChoice && snapshot.character) character.setLook(snapshot.character);
    this.selectedSeasonId = saveSeasonId(snapshot, this.currentMonth);
    this.savedTandem = snapshot.tandem;
    this.state = snapshot.sim;
    this.inventory = snapshot.inventory;
    this.tripSeed = snapshot.seed;
    this.bikeId = snapshot.bikeId;
    // Dự báo hiện tại chỉ khớp mùa thật, không khớp chuyến lưu từ mùa khác.
    this.realWeather = snapshot.realWeather && this.seasonId === seasonForMonth(this.currentMonth);
    this.forecast = null;
    this.weatherStatus = 'off';
    this.difficulty = effectiveDifficulty(this.difficulties[snapshot.difficultyId], bike);
    this.baseParams = { ...bike.params };
    this.limits = rideLimits(this.state);
    this.refreshParams();
    this.eventState = snapshot.eventState;
    this.pendingEvents = snapshot.pendingEventIds.flatMap((id) => {
      const event = eventDefs.find((entry) => entry.id === id);
      return event ? [event] : [];
    });
    this.tripId = snapshot.tripId;
    this.stats = snapshot.stats;
    this.loopVisited = snapshot.ride.loopVisited ?? false;
    this.busChoice = false;
    this.busChoiceAnswered = false;
    // RideSession shares this object while preparing, as it does during fast travel.
    const position = normalizeSaveRide(snapshot.ride, this.route.id);
    Object.assign(this.ride, position);
    Object.assign(this.rideSource, this.content.network ? position : snapshot.ride);
    this.rideSource.speedMps = 0;
    this.ride.distM = snapshot.ride.distM;
    this.ride.lateralM = snapshot.ride.lateralM;
    this.ride.speedMps = 0;
    const booking = snapshot.tandem?.support;
    this.support =
      booking &&
      this.content.network &&
      rentalPoints.some((rental) => rental.id === booking.rentalId)
        ? new SupportRide(this.content.network, this.ride, this.seed, this.state.clockMin, booking)
        : undefined;
    this.supportFastForwardOn = false;
    this.preparing = false;
    this.weather = this.weatherAt();
    this.updateTripPosition();
    this.showPending();
    if (this.realWeather) {
      this.weatherStatus = 'loading';
      void fetchWeather().then((forecast) =>
        this.setForecast(forecast, forecast ? 'used' : 'fallback'),
      );
    }
    this.publish(this.ride);
  }

  saveNow(retryKeepsakes = true): boolean {
    if (this.preparing || !this.tripId || (this.group ? !this.groupPersistent : !this.persistent))
      return false;
    // Quest completion already tried once; only later saves retry its debt.
    if (retryKeepsakes) this.retryKeepsakes();
    const save = this.toSave();
    if (this.group) {
      // A group snapshot owns only the group slot, even if its writer is unavailable.
      this.saveFailed = !this.storage.writeGroup?.(this.group.code, save);
    } else {
      this.saveFailed = !this.storage.write(save);
    }
    this.putAway(save);
    this.publish(this.ride);
    return !this.saveFailed;
  }
  /** Keeps a copy of a trip that has ended, because the next trip clears the running save. */
  private putAway(save: SaveGame) {
    if (!save.stats.finished) return;
    try {
      const trip = finishedTripFrom(save, {
        group: this.group !== undefined,
        endedByCliff: this.endedByCliff,
        stranded: this.tandemRole === 'walker',
        titles: this.tripTitles,
      });
      if (trip) this.storage.archive?.(trip);
    } catch {
      // Losing a memory is a pity; stopping the finish or the next trip would be worse.
    }
  }

  private noteRoad(place: JournalPlace, continuous = false) {
    const journal = recordRide(this.stats.journal, place, { continuous });
    if (journal !== this.stats.journal) this.stats = { ...this.stats, journal };
  }
  private noteFall(kind: FallKind) {
    this.stats = { ...this.stats, journal: recordFall(this.stats.journal, this.ride, kind) };
  }

  toggleBackpack() {
    if (
      this.preparing ||
      this.busChoice ||
      this.menu ||
      this.event ||
      this.photo ||
      this.cutscene ||
      this.activeCrash ||
      this.activeRescue
    )
      return;
    this.backpack = !this.backpack;
    if (this.backpack || !this.showNextCutscene()) this.showPending();
    this.ride.speedMps = 0;
    this.publish(this.ride);
  }

  consume(id: ItemId) {
    if (!this.backpack) return 'notInBag';
    const result = consumeItem(this.state, this.inventory, id);
    if (!result.ok) return result.reason;
    this.inventory = result.inventory;
    const status = this.finish(result);
    if (status === 'success' && id === 'first-aid') this.queueCutscene('so-cuu');
    return status;
  }

  openMenu(target: Poi | RouteStop) {
    if (this.paused || this.ride.speedMps * 3.6 >= VISIT_MAX_KMH) return;
    const valid =
      'osmId' in target
        ? nearestPoiOn(
            this.poisBySegment.get(this.ride.segmentId) ?? [],
            this.ride,
            this.route.id,
            120,
          )
        : stopAt(this.currentStops, this.ride.distM);
    if (valid?.id !== target.id) return;
    this.menu = target;
    this.ride.speedMps = 0;
    this.publish(this.ride);
  }

  closeMenu() {
    this.menu = undefined;
    if (!this.showNextCutscene()) this.showPending();
    this.saveNow();
    this.publish(this.ride);
  }

  private finish(
    result: SimResult,
    prevDistM = this.ride.odometerM,
    prevWeather = this.weather,
    simEvents: SimEvent[] = [],
    questAction?: { event: QuestEvent | undefined; clockMin: number; saveAlways: boolean },
  ): string {
    if (!result.ok) return result.reason;
    this.stats = recordStep(this.stats, {
      prevFaults: this.state.faults,
      nextFaults: result.state.faults,
      playDtS: 0,
    });
    this.state = result.state;
    const questCompleted = questAction?.event
      ? this.applyQuestProgress(questAction.event, questAction.clockMin)
      : false;
    this.updateTripPosition();
    this.schedule(prevDistM, prevWeather, simEvents);
    this.limits = rideLimits(this.state);
    this.refreshParams();
    if (questCompleted || questAction?.saveAlways) this.saveNow(!questCompleted);
    this.publish(this.ride);
    return 'success';
  }

  refuel(liters: number) {
    if (this.tandemRole === 'passenger' || this.tandemRole === 'walker') return 'unavailable';
    if (!this.menu || !('osmId' in this.menu) || this.menu.kind !== 'fuel') return 'unavailable';
    const status = this.finish(refuel(this.state, liters, this.content.economy.fuelPricePerL));
    if (status === 'success') {
      this.queueCutscene('do-xang');
      this.emitSound('refuel');
    }
    return status;
  }

  buyMeal(id: string) {
    const meal = this.menuPrices?.meals.find((item) => item.id === id);
    if (!meal || !this.menu || !('osmId' in this.menu) || this.menu.kind !== 'food')
      return 'unavailable';
    const status = this.finishQuestAction(() => buyMeal(this.state, meal), 'eat', id);
    const cutsceneId = this.content.mealCutscenes?.[id];
    if (status === 'success' && cutsceneId) this.queueCutscene(cutsceneId);
    return status;
  }

  stayOvernight() {
    if (!this.menu || !('osmId' in this.menu) || this.menu.kind !== 'lodging') return 'unavailable';
    // Tại sao: chốt giá trước khi ngủ vì hành động có thể chuyển sang ngày mới.
    const prices = this.menuPrices;
    if (!prices) return 'unavailable';
    const injured = (this.state.injury ?? 'none') !== 'none';
    const status = this.finishQuestAction(
      () =>
        stayOvernight(
          this.state,
          prices.lodgingPerNightVnd,
          this.seasonalDifficulty,
          this.content.economy.wakeMinuteOfDay,
        ),
      'sleep',
      undefined,
      true,
    );
    if (status === 'success') {
      this.queueCutscene(injured ? 'ngu-homestay-cham-soc' : 'ngu-homestay');
    }
    return status;
  }

  repair(fault: FaultId) {
    if (this.tandemRole === 'passenger' || this.tandemRole === 'walker') return 'unavailable';
    if (!this.menu || !('osmId' in this.menu) || this.menu.kind !== 'repair') return 'unavailable';
    const status = this.finish(
      repairAtShop(this.state, fault, this.content.economy.repairPriceVnd[fault]),
    );
    if (status === 'success') this.queueCutscene('sua-xe');
    return status;
  }

  rest() {
    if (!this.menu || 'osmId' in this.menu) return 'unavailable';
    const status = this.finishQuestAction(
      () => ({
        ok: true,
        state: restBreak(
          this.state,
          this.content.economy.scenicRestMinutes,
          this.seasonalDifficulty,
        ),
      }),
      'rest',
    );
    if (status === 'success') this.queueCutscene('nghi-chan');
    return status;
  }

  fastTravel() {
    if (this.tandemRole !== 'solo') return 'unavailable';
    if (this.ride.segmentId !== this.route.id || this.ride.dir !== 1) return 'unavailable';
    if (!this.menu || 'osmId' in this.menu) return 'unavailable';
    const next = nextStop(this.route.stops, this.menu.distM);
    if (!next) return 'unavailable';
    if (hasQuestCargo(this.questLog, this.content.quests)) return 'questCargo';
    const prevDistM = this.ride.odometerM;
    const startDistM = this.ride.distM;
    const prevWeather = this.weatherAt();
    const result = fastTravel(
      this.state,
      this.ride.distM,
      next.distM,
      this.route.points,
      this.seasonalDifficulty,
      { loadKg: packTotals(this.inventory, items).weightKg },
    );
    if (!result.ok) return result.reason;
    this.arrivalBrakeHeld = false;
    // The start first: the last place written down may be one the bike was since moved from.
    this.noteRoad(this.ride);
    this.ride.odometerM += result.arrivedM - startDistM;
    this.ride.distM = result.arrivedM;
    this.noteRoad(this.ride, true);
    this.rideSource.distM = result.arrivedM;
    this.rideSource.speedMps = 0;
    this.ride.speedMps = 0;
    this.recentEvents = this.recentEvents
      .concat(result.events.map((event) => ({ event, clockMin: result.state.clockMin })))
      .slice(-5);
    this.menu = undefined;
    this.checkPassportArrival();
    this.finish(result, prevDistM, prevWeather, result.events);
    this.saveNow();
    return result.interrupted ? 'interrupted' : 'success';
  }

  callRescue() {
    if (this.tandemRole === 'passenger' || this.tandemRole === 'walker') return 'unavailable';
    if (this.paused || this.state.fuelL > 0) return 'unavailable';
    const result = callRescue(this.state, this.content.economy.rescueFuelVnd);
    if (result.ok) {
      this.arrivalBrakeHeld = false;
      this.stopAutopilot('crash');
    }
    return this.finish(result);
  }

  steering(input: RideInput): RideInput {
    const tandem = this.tandem?.state();
    this.refreshParams();
    this.waitingFor = '';
    if (tandem?.kind === 'stranded' && tandem.status === 'waiting-support') {
      Object.assign(this.input, { throttle: 0, brake: 1, steer: 0 });
      this.autopilotStep = true;
      return this.input;
    }
    if (this.tandemRole === 'passenger') {
      Object.assign(this.input, { throttle: 0, brake: 0, steer: 0 });
      return this.input;
    }
    if (tandem?.kind === 'stranded' && tandem.status === 'support-ride') {
      const network = this.content.network;
      if (network && this.support?.plan) {
        if (!this.support.started) {
          this.placeRide({ ...this.ride, dir: this.support.plan.dir });
          this.support.started = true;
        }
        Object.assign(
          this.input,
          this.support.steering(network, this.ride, this.params, this.surroundings),
        );
        this.waitingFor = this.support.waitingFor;
      } else Object.assign(this.input, { throttle: 0, brake: 1, steer: 0 });
      this.autopilotStep = true;
      return this.input;
    }
    const wasOn = this.autopilotOn;
    const wasVisiting = this.visits.target;
    this.checkAutopilot();
    const manualSteer = this.manualKeys?.steer ?? input.steer;
    if (this.manualKeys?.pedal ?? (input.throttle > 0 || input.brake > 0)) {
      this.arrivalBrakeHeld = false;
      this.stopAutopilot('pedal');
    }
    this.visits.feelGas(input.throttle);
    const visiting = this.visits.target;
    this.autopilotStep = this.autopilotOn || visiting !== undefined;
    if (this.autopilotStep) {
      if (this.autopilotOn) {
        if (this.wasManualSteer && manualSteer === 0) this.captureLane();
        this.wasManualSteer = manualSteer !== 0;
      }
      const network = this.content.network ?? {
        ...this.route,
        segments: [this.route],
        junctions: [],
      };
      const ride = this.ride;
      const pose =
        'x' in ride &&
        'y' in ride &&
        'headingRad' in ride &&
        typeof ride.x === 'number' &&
        typeof ride.y === 'number' &&
        typeof ride.headingRad === 'number'
          ? { ...ride, x: ride.x, y: ride.y, headingRad: ride.headingRad }
          : initSteerRide(network, ride);
      const command = autopilotCommand(pose, {
        network,
        params: this.params,
        roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
        gradeAt: (road, distM) => routeFrameAt(road.points, distM).grade,
        curvatureAt: (road, distM) => routeFrameAt(road.points, distM).curvaturePerM,
        stops: visiting ? [visiting] : this.currentStops,
        skipStopIds: visiting ? new Set() : this.skipStopIds,
        laneOffsetM: this.laneOffsetM,
        ...this.surroundings?.(pose),
      });
      this.waitingFor = command.waitingFor?.cause ?? '';
      input = {
        ...(visiting ? this.visits.ride(command, input) : command.input),
        steer: manualSteer !== 0 || !this.autopilotOn ? input.steer : command.input.steer,
      };
      // At a place the card opens after this step; the autopilot has no arrival of its own there.
      if (command.arrived !== null && this.autopilotOn && !this.visits.arrival) {
        this.arrivalBrakeHeld = true;
        if (command.arrived.kind === 'stop') {
          this.skipStopIds.add(command.arrived.stopId);
          const trip = this.content.trip;
          if (
            trip &&
            this.ride.segmentId === trip.mainSegmentId &&
            this.ride.dir === 1 &&
            command.arrived.stopId === trip.busStopId &&
            !this.busChoiceAnswered
          ) {
            this.busChoice = true;
            this.autopilotNotice = null;
            this.stopAutopilot('tripPrompt');
            this.stopForRecovery();
            this.arrivalBrakeHeld = true;
            this.saveNow();
          } else {
            this.autopilotNotice = { kind: 'arrivedStop', stopId: command.arrived.stopId };
            this.stopAutopilot('stop');
          }
        } else this.stopAutopilot('deadEnd');
      }
    }
    if (this.arrivalBrakeHeld) {
      input = { ...input, throttle: 0, brake: 1 };
      this.autopilotStep = true;
    }
    if (wasOn !== this.autopilotOn || wasVisiting !== this.visits.target) this.publish(this.ride);
    this.input.throttle = input.throttle;
    this.input.brake = input.brake;
    this.input.steer = shakeSteer(input.steer, this.limits.steerShake, this.elapsedS);
    return this.input;
  }

  commit(prev: NetRideState, next: NetRideState, dtS: number, grade: number, brake: number): void;
  commit(prev: RideState, next: RideState, dtS: number, grade: number, brake: number): void;
  commit(
    previous: RideState | NetRideState,
    following: RideState | NetRideState,
    dtS: number,
    grade: number,
    brake: number,
  ) {
    if (this.paused) return;
    const prev = this.networkRide(previous);
    const next = this.networkRide(following);
    const { trip, network } = this.content;
    if (
      trip &&
      network &&
      !this.busChoiceAnswered &&
      prev.segmentId === trip.mainSegmentId &&
      prev.dir === 1 &&
      next.segmentId === trip.loopSegmentId &&
      reachedBusChoice(network, trip, {
        ...prev,
        distM: prev.distM + Math.max(0, next.odometerM - prev.odometerM),
      })
    ) {
      const main = this.segments.get(trip.mainSegmentId);
      if (main === undefined) throw new Error('Unknown main segment');
      // A step can skip the entire choice zone. Clamp before sim accounting and
      // loopVisited, including the steering pose so continuing starts on the main road.
      Object.assign(
        next,
        initSteerRide(network, {
          ...next,
          segmentId: main.id,
          dir: 1,
          distM: main.lengthM,
          odometerM: prev.odometerM + Math.max(0, main.lengthM - prev.distM),
          lateralM: prev.lateralM,
          speedMps: 0,
        }),
      );
    }
    this.rideSource = following;
    this.ride = next;
    this.checkPassportArrival();
    const prevWeather = this.weather;
    this.weather = this.weatherAt();
    const role = this.tandemRole;
    const stranded = this.tandem?.state();
    // Riding pillion on the motorbike taxi costs a passenger's effort, not a walker's.
    const onTaxi = stranded?.kind === 'stranded' && stranded.status === 'support-ride';
    const step =
      role === 'passenger' || onTaxi ? stepPassenger : role === 'walker' ? stepWalker : stepSim;
    const loadKg =
      packTotals(this.inventory, items).weightKg +
      questCargoTotals(this.questLog, this.content.quests).weightKg;
    if (role === 'passenger') this.tandem?.publishLoadKg?.(loadKg);
    const result = step(
      this.state,
      {
        ...simInputFromRide({
          prevDistM: prev.odometerM,
          nextDistM: next.odometerM,
          realDtS: dtS,
          speedMps: (prev.speedMps + next.speedMps) / 2,
          grade,
          brake: this.autopilotStep ? this.input.brake : brake,
          roadRoughness: 0,
          raining: this.weather.raining,
          hasRaincoat: hasItem(this.inventory, 'raincoat'),
          loadKg:
            role === 'driver' ? tandemLoadKg(loadKg, this.tandem?.partnerLoadKg?.() ?? 0) : loadKg,
        }),
        coldStaminaMul: seasonById(this.seasonId).coldStaminaMul,
      },
      this.difficulty,
    );
    this.stats = recordStep(this.stats, {
      prevFaults: this.state.faults,
      nextFaults: result.state.faults,
      playDtS: dtS,
    });
    // Where the step began differs from where the last one ended after placeRide or a resume.
    // A passenger is still being driven while their own map or backpack pauses these steps.
    this.noteRoad(prev, role === 'passenger');
    this.noteRoad(next);
    this.state = result.state;
    if (role === 'driver') this.tandem?.publishBikeState(bikeShareOf(this.state));
    const tandem = this.tandem?.state();
    if (
      tandem?.kind === 'stranded' &&
      tandem.status === 'support-ride' &&
      this.support?.arrived(next)
    ) {
      next.speedMps = following.speedMps = 0;
    }
    const tripPaused = this.updateTripPosition();
    this.schedule(prev.odometerM, prevWeather, result.events);
    this.elapsedS += dtS;
    this.sincePublishS += dtS;
    this.limits = rideLimits(this.state);
    const wasAtRest = this.hudShow.atRest;
    this.hudShow = stepHudShow(this.hudShow, {
      dtS,
      speedKmh: Math.max(0, next.speedMps * 3.6),
      gas: this.input.throttle > GAS_FELT,
      levels: hudLevels(this.state),
      always: getGaugesAlways(),
    });
    // Always derive from the original bike so brake penalties never compound.
    this.refreshParams();
    if (result.events.length > 0) {
      this.recentEvents = this.recentEvents
        .concat(result.events.map((event) => ({ event, clockMin: this.state.clockMin })))
        .slice(-5);
    }
    this.sinceSaveS += dtS;
    if (tripPaused) {
      this.saveNow();
      this.publish(next);
      return;
    }
    // Finish detection also runs for dev URLs; saveNow alone guards persistent writes.
    if (
      !(this.content.trip && this.content.network) &&
      next.segmentId === this.route.id &&
      next.dir === 1 &&
      isAtFinish(next.distM, this.route.lengthM)
    ) {
      this.finished = true;
      this.stats = markFinished(this.stats);
      this.saveNow();
      this.publish(next);
      return;
    }
    if (this.sinceSaveS >= 30) {
      this.sinceSaveS %= 30;
      this.saveNow();
    }
    const wasAutopilotOn = this.autopilotOn;
    const { arrival } = this.visits;
    // A breakdown in this very step has its card first; the button is still there afterwards.
    if (arrival && !this.paused) this.openVisit(arrival);
    this.checkAutopilot();
    if (
      wasAutopilotOn !== this.autopilotOn ||
      // The cards must be gone the moment the rider gives gas, not up to a tenth of a second later.
      wasAtRest !== this.hudShow.atRest ||
      this.event ||
      this.sincePublishS >= 0.1 ||
      result.events.length > 0
    )
      this.publish(next);
  }

  chooseBus() {
    if (!this.busChoice || this.finished) return;
    this.busChoice = false;
    this.completeTrip('bus');
    this.saveNow();
    this.publish(this.ride);
  }

  chooseContinue() {
    if (!this.busChoice || this.finished) return;
    this.busChoice = false;
    // Staying at the junction after answering must not open the choice every frame.
    this.busChoiceAnswered = true;
    this.showPending();
    this.saveNow();
    this.publish(this.ride);
  }

  private completeTrip(kind: 'bus' | 'loop') {
    this.finished = true;
    this.stats = { ...markFinished(this.stats), finishKind: kind };
    this.stopForRecovery();
  }

  private updateTripPosition(): boolean {
    const { trip, network } = this.content;
    if (!trip || !network || this.finished) return false;
    if (this.ride.segmentId === trip.loopSegmentId) this.loopVisited = true;
    const main = this.segments.get(trip.mainSegmentId);
    // Rearm only after leaving the main-road approach, so a turn at the junction is harmless.
    if (main && this.ride.segmentId === trip.mainSegmentId && this.ride.distM < main.lengthM - 200)
      this.busChoiceAnswered = false;
    if (reachedLoopFinish(trip, this.ride, this.loopVisited)) {
      this.completeTrip('loop');
      return true;
    }
    if (!this.busChoiceAnswered && reachedBusChoice(network, trip, this.ride)) {
      this.busChoice = true;
      this.stopForRecovery();
      return true;
    }
    return false;
  }

  private publish(ride: NetRideState) {
    this.checkAutopilot();
    useGameStore.setState(
      {
        session: this,
        questLog: this.questLog,
        questNotice: this.questNotice,
        autopilotOn: this.autopilotOn,
        autopilotNotice: this.autopilotNotice,
        autopilotOffReason: this.autopilotOffReason,
        autopilotWaiting: this.autopilotWaiting,
        event: this.event,
        weather: this.weather,
        weatherStatus: this.weatherStatus,
        preparing: this.preparing,
        backpack: this.backpack,
        inventory: this.inventory,
        seed: this.seed,
        nearbyPoi: nearestPoiOn(
          this.poisBySegment.get(ride.segmentId) ?? [],
          ride,
          this.route.id,
          120,
        ),
        upcomingPoi: upcomingPoiOn(
          this.poisBySegment.get(ride.segmentId) ?? [],
          ride,
          this.route.id,
        ),
        nearbyStop: stopAt(this.currentStops, ride.distM),
        nearbyEvent: this.visits.look(this.paused ? [] : this.eventSpots, this.visitRider),
        visitingEvent: this.visits.target !== undefined,
        menu: this.menu,
        sim: this.state,
        difficultyId: this.difficulty.id,
        speedKmh: ride.speedMps * 3.6,
        km: ride.distM / 1000,
        dir: ride.dir,
        limits: this.limits,
        recentEvents: this.recentEvents,
        atRest: this.hudShow.atRest,
        hudShown: this.hudShow.shown,
      },
      true,
    );
    this.sincePublishS = 0;
  }
}
