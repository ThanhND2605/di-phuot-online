import { bikes, items } from '@phuot/content';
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
} from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import type { TimedSimEvent } from '../state/game-store';

export class SimSession {
  preparing: boolean;
  backpack = false;
  inventory: Inventory = {};
  readonly seed: number;
  get paused() {
    return this.preparing || this.backpack || Boolean(this.menu);
  }
  menu: Poi | RouteStop | undefined;
  private ride: RideState;
  readonly content: { economy: typeof economy; haGiangPois: typeof haGiangPois };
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
    content: { economy: typeof economy; haGiangPois: typeof haGiangPois },
    route: Route,
  ) {
    this.content = content;
    this.route = route;
    this.ride = ride;
    this.baseParams = baseParams;
    const id = query.get('difficulty');
    this.difficulty = difficulties[id === 'relaxed' || id === 'real' ? id : 'phuot'];
    this.preparing = !(
      ['km', 'fuel', 'difficulty', 'seed', 'fly'].some((key) => query.has(key)) ||
      query.get('skipPrep') === '1'
    );
    const seed = Number(
      query.get('seed') ?? (this.preparing ? crypto.getRandomValues(new Uint32Array(1))[0] : 1),
    );
    this.seed = Number.isSafeInteger(seed) ? seed : 1;
    this.state = createInitialState(this.difficulty, Number.isSafeInteger(seed) ? seed : 1, 6);
    this.state.moneyVnd -= bikes.find((bike) => bike.id === 'wave')!.rentalVnd;
    // Play-test override, like ?km=, for quickly trying the out-of-fuel behavior.
    const fuel = query.get('fuel');
    if (fuel !== null && fuel.trim() !== '' && Number.isFinite(Number(fuel))) {
      this.state.fuelL = Math.max(0, Math.min(SIM_CONSTANTS.tankL, Number(fuel)));
    }
    this.limits = rideLimits(this.state);
    this.params = applyRideLimits(this.baseParams, this.limits);
    this.publish(ride);
  }

  startPrepared(result: Extract<FinalizePrepResult, { ok: true }>) {
    if (!this.preparing) return;
    this.state = result.state;
    this.inventory = result.inventory;
    this.difficulty = result.difficulty;
    this.baseParams = result.params;
    this.preparing = false;
    this.finish({ ok: true, state: this.state });
  }

  toggleBackpack() {
    if (this.preparing || this.menu) return;
    this.backpack = !this.backpack;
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
    this.publish(this.ride);
  }

  private finish(result: SimResult): string {
    if (!result.ok) return result.reason;
    this.state = result.state;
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
    this.finish(result);
    return result.interrupted ? 'interrupted' : 'success';
  }

  callRescue() {
    if (this.menu || this.state.fuelL > 0) return 'unavailable';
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
        raining: false,
        hasRaincoat: hasItem(this.inventory, 'raincoat'),
        loadKg: packTotals(this.inventory, items).weightKg,
      }),
      this.difficulty,
    );
    this.state = result.state;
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
    if (this.sincePublishS >= 0.1 || result.events.length > 0) this.publish(next);
  }

  private publish(ride: RideState) {
    useGameStore.setState(
      {
        session: this,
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
