import {
  applyChoice,
  initEventState,
  nextEvent,
  seededWeather,
  forecastWeather,
} from '@phuot/shared';
import type { Choice, EventDef, EventState, Forecast, Weather } from '@phuot/shared';
import { bikes, items, packLimits, eventDefs, eventRatePerKm, photoOptions } from '@phuot/content';
import { hasItem, packTotals, useItem as consumeItem } from '@phuot/shared';
import type { Inventory, ItemId, FinalizePrepResult } from '@phuot/shared';
import type { economy, haGiangPois } from '@phuot/content';
import {
  buyMeal,
  callRescue,
  fastTravel,
  nearestPoi,
  upcomingPoi,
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
  SimState,
  SimEvent,
} from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import type { TimedSimEvent } from '../state/game-store';
import { parseStartHour } from './start-hour';

export class SimSession {
  preparing: boolean;
  eventState: EventState;
  event: EventDef | undefined;
  private pendingEvents: EventDef[] = [];
  forecast: Forecast | null = null;
  weatherStatus: 'off' | 'loading' | 'used' | 'fallback' = 'off';
  weather: Weather = { raining: false, fog: false };
  private forcedWeather: Weather | undefined;
  private startHour: number | undefined;
  private get fogCenterM() {
    return this.route.stops.find((stop) => stop.id === 'ma-pi-leng')?.distM ?? Infinity;
  }
  private weatherAt() {
    return (
      this.forcedWeather ??
      (this.forecast && forecastWeather(this.forecast, this.state.clockMin)) ??
      seededWeather(this.seed, this.state.clockMin, this.ride.distM, this.fogCenterM)
    );
  }
  private schedule(prevDistM: number, prevWeather: Weather, simEvents: SimEvent[] = []) {
    this.weather = this.weatherAt();
    const result = nextEvent(
      this.eventState,
      {
        prevDistM,
        nextDistM: this.ride.distM,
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
    if (this.paused || !this.pendingEvents.length) return;
    this.event = this.pendingEvents.shift();
    this.ride.speedMps = 0;
  }
  setForecast(forecast: Forecast | null, status: 'used' | 'fallback') {
    this.forecast = forecast;
    this.weatherStatus = status;
    this.publish(this.ride);
  }
  choose(id: string) {
    const choice = this.event?.choices.find((entry) => entry.id === id);
    if (!choice) return 'unavailable';
    const result = applyChoice(
      this.state,
      this.inventory,
      choice,
      this.difficulty,
      items,
      packLimits,
    );
    if (!result.ok) return result.reason;
    this.event = undefined;
    this.inventory = result.inventory;
    return this.finish(result);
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
    const result = applyChoice(
      this.state,
      this.inventory,
      choice,
      this.difficulty,
      items,
      packLimits,
    );
    if (!result.ok) return result.reason;
    this.inventory = result.inventory;
    return this.finish(result);
  }
  get mountedPhotoPose() {
    return this.content.photoOptions.poses.find((pose) => pose.stance === 'mounted')!;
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
  setPhotoPose(id: string) {
    if (!this.photo || !this.content.photoOptions.poses.some((pose) => pose.id === id)) return;
    this.photo = { poseId: id };
    this.publish(this.ride);
  }
  backpack = false;
  inventory: Inventory = {};
  readonly seed: number;
  get paused() {
    return (
      this.preparing ||
      this.backpack ||
      Boolean(this.menu) ||
      Boolean(this.event) ||
      Boolean(this.photo)
    );
  }
  menu: Poi | RouteStop | undefined;
  private ride: RideState;
  readonly content: {
    economy: typeof economy;
    haGiangPois: typeof haGiangPois;
    photoOptions: typeof photoOptions;
  };
  readonly route: Route;
  state: SimState;
  limits: RideLimits;
  params: MotorbikeParams;
  difficulty: DifficultyParams;
  private baseParams: MotorbikeParams;
  private elapsedS = 0;
  private sincePublishS = 0;
  private recentEvents: TimedSimEvent[] = [];
  private readonly input: RideInput = { throttle: 0, brake: 0, steer: 0 };

  constructor(
    baseParams: MotorbikeParams,
    difficulties: Record<DifficultyId, DifficultyParams>,
    query: URLSearchParams,
    ride: RideState,
    content: {
      economy: typeof economy;
      haGiangPois: typeof haGiangPois;
      photoOptions?: typeof photoOptions;
    },
    route: Route,
  ) {
    this.content = { ...content, photoOptions: content.photoOptions ?? photoOptions };
    this.route = route;
    this.ride = ride;
    this.baseParams = baseParams;
    const id = query.get('difficulty');
    this.difficulty = difficulties[id === 'relaxed' || id === 'real' ? id : 'phuot'];
    this.preparing =
      query.get('skipPrep') === '0' ||
      !(
        ['km', 'fuel', 'difficulty', 'seed', 'fly', 'event', 'hour', 'weather'].some((key) =>
          query.has(key),
        ) || query.get('skipPrep') === '1'
      );
    const seed = Number(
      query.get('seed') ?? (this.preparing ? crypto.getRandomValues(new Uint32Array(1))[0] : 1),
    );
    this.seed = Number.isSafeInteger(seed) ? seed : 1;
    this.startHour = parseStartHour(query.get('hour'));
    const weather = query.get('weather');
    if (weather === 'clear' || weather === 'rain' || weather === 'fog')
      this.forcedWeather = { raining: weather === 'rain', fog: weather === 'fog' };
    this.eventState = initEventState(this.seed);
    this.state = createInitialState(this.difficulty, Number.isSafeInteger(seed) ? seed : 1, 6);
    if (this.startHour !== undefined) this.state.clockMin = this.startHour * 60;
    this.state.moneyVnd -= bikes.find((bike) => bike.id === 'wave')!.rentalVnd;
    // Play-test override, like ?km=, for quickly trying the out-of-fuel behavior.
    const fuel = query.get('fuel');
    if (fuel !== null && fuel.trim() !== '' && Number.isFinite(Number(fuel))) {
      this.state.fuelL = Math.max(0, Math.min(SIM_CONSTANTS.tankL, Number(fuel)));
    }
    this.limits = rideLimits(this.state);
    this.params = applyRideLimits(this.baseParams, this.limits);
    this.weather = this.weatherAt();
    const forced = eventDefs.find((entry) => entry.id === query.get('event'));
    if (forced) {
      this.pendingEvents.push(forced);
      this.eventState.counts[forced.id] = 1;
      this.eventState.lastEventM = ride.distM;
      if (forced.trigger.kind === 'fogZone') this.eventState.fogSeen = true;
    }
    this.showPending();
    this.publish(ride);
  }

  startPrepared(result: Extract<FinalizePrepResult, { ok: true }>) {
    if (!this.preparing) return;
    this.state = result.state;
    if (this.startHour !== undefined) this.state.clockMin = this.startHour * 60;
    this.inventory = result.inventory;
    this.difficulty = result.difficulty;
    this.baseParams = result.params;
    this.preparing = false;
    this.finish({ ok: true, state: this.state });
  }

  toggleBackpack() {
    if (this.preparing || this.menu || this.event || this.photo) return;
    this.backpack = !this.backpack;
    this.showPending();
    this.ride.speedMps = 0;
    this.publish(this.ride);
  }

  consume(id: ItemId) {
    if (!this.backpack) return 'notInBag';
    const result = consumeItem(this.state, this.inventory, id);
    if (!result.ok) return result.reason;
    this.inventory = result.inventory;
    return this.finish(result);
  }

  openMenu(target: Poi | RouteStop) {
    if (this.paused || this.ride.speedMps * 3.6 >= 15) return;
    const valid =
      'osmId' in target
        ? nearestPoi(this.content.haGiangPois.pois, this.ride.distM, 120)
        : stopAt(this.route.stops, this.ride.distM);
    if (valid?.id !== target.id) return;
    this.menu = target;
    this.ride.speedMps = 0;
    this.publish(this.ride);
  }

  closeMenu() {
    this.menu = undefined;
    this.showPending();
    this.publish(this.ride);
  }

  private finish(
    result: SimResult,
    prevDistM = this.ride.distM,
    prevWeather = this.weather,
    simEvents: SimEvent[] = [],
  ): string {
    if (!result.ok) return result.reason;
    this.state = result.state;
    this.schedule(prevDistM, prevWeather, simEvents);
    this.limits = rideLimits(this.state);
    this.params = applyRideLimits(this.baseParams, this.limits);
    this.publish(this.ride);
    return 'success';
  }

  refuel(liters: number) {
    if (!this.menu || !('osmId' in this.menu) || this.menu.kind !== 'fuel') return 'unavailable';
    return this.finish(refuel(this.state, liters, this.content.economy.fuelPricePerL));
  }

  buyMeal(id: string) {
    const meal = this.content.economy.meals.find((item) => item.id === id);
    if (!meal || !this.menu || !('osmId' in this.menu) || this.menu.kind !== 'food')
      return 'unavailable';
    return this.finish(buyMeal(this.state, meal));
  }

  stayOvernight() {
    if (!this.menu || !('osmId' in this.menu) || this.menu.kind !== 'lodging') return 'unavailable';
    return this.finish(
      stayOvernight(
        this.state,
        this.content.economy.lodgingPerNightVnd,
        this.difficulty,
        this.content.economy.wakeMinuteOfDay,
      ),
    );
  }

  repair(fault: FaultId) {
    if (!this.menu || !('osmId' in this.menu) || this.menu.kind !== 'repair') return 'unavailable';
    return this.finish(repairAtShop(this.state, fault, this.content.economy.repairPriceVnd[fault]));
  }

  rest() {
    if (!this.menu || 'osmId' in this.menu) return 'unavailable';
    return this.finish({
      ok: true,
      state: restBreak(this.state, this.content.economy.scenicRestMinutes, this.difficulty),
    });
  }

  fastTravel() {
    if (!this.menu || 'osmId' in this.menu) return 'unavailable';
    const next = nextStop(this.route.stops, this.menu.distM);
    if (!next) return 'unavailable';
    const prevDistM = this.ride.distM;
    const prevWeather = this.weatherAt();
    const result = fastTravel(
      this.state,
      this.ride.distM,
      next.distM,
      this.route.points,
      this.difficulty,
      { loadKg: packTotals(this.inventory, items).weightKg },
    );
    if (!result.ok) return result.reason;
    this.ride.distM = result.arrivedM;
    this.ride.speedMps = 0;
    this.recentEvents = this.recentEvents
      .concat(result.events.map((event) => ({ event, clockMin: result.state.clockMin })))
      .slice(-5);
    this.menu = undefined;
    this.finish(result, prevDistM, prevWeather, result.events);
    return result.interrupted ? 'interrupted' : 'success';
  }

  callRescue() {
    if (this.paused || this.state.fuelL > 0) return 'unavailable';
    return this.finish(callRescue(this.state, this.content.economy.rescueFuelVnd));
  }

  steering(input: RideInput): RideInput {
    this.input.throttle = input.throttle;
    this.input.brake = input.brake;
    this.input.steer = shakeSteer(input.steer, this.limits.steerShake, this.elapsedS);
    return this.input;
  }

  commit(prev: RideState, next: RideState, dtS: number, grade: number, brake: number) {
    if (this.paused) return;
    this.ride = next;
    const prevWeather = this.weather;
    this.weather = this.weatherAt();
    const result = stepSim(
      this.state,
      simInputFromRide({
        prevDistM: prev.distM,
        nextDistM: next.distM,
        realDtS: dtS,
        speedMps: (prev.speedMps + next.speedMps) / 2,
        grade,
        brake,
        roadRoughness: 0,
        raining: this.weather.raining,
        hasRaincoat: hasItem(this.inventory, 'raincoat'),
        loadKg: packTotals(this.inventory, items).weightKg,
      }),
      this.difficulty,
    );
    this.state = result.state;
    this.schedule(prev.distM, prevWeather, result.events);
    this.elapsedS += dtS;
    this.sincePublishS += dtS;
    this.limits = rideLimits(this.state);
    // Always derive from the original bike so brake penalties never compound.
    this.params = applyRideLimits(this.baseParams, this.limits);
    if (result.events.length > 0) {
      this.recentEvents = this.recentEvents
        .concat(result.events.map((event) => ({ event, clockMin: this.state.clockMin })))
        .slice(-5);
    }
    if (this.event || this.sincePublishS >= 0.1 || result.events.length > 0) this.publish(next);
  }

  private publish(ride: RideState) {
    useGameStore.setState(
      {
        session: this,
        event: this.event,
        weather: this.weather,
        weatherStatus: this.weatherStatus,
        preparing: this.preparing,
        backpack: this.backpack,
        inventory: this.inventory,
        seed: this.seed,
        nearbyPoi: nearestPoi(this.content.haGiangPois.pois, ride.distM, 120),
        upcomingPoi: upcomingPoi(this.content.haGiangPois.pois, ride.distM),
        nearbyStop: stopAt(this.route.stops, ride.distM),
        menu: this.menu,
        sim: this.state,
        difficultyId: this.difficulty.id,
        speedKmh: ride.speedMps * 3.6,
        km: ride.distM / 1000,
        limits: this.limits,
        recentEvents: this.recentEvents,
      },
      true,
    );
    this.sincePublishS = 0;
  }
}
