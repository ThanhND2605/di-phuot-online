import {
  applyRideLimits,
  createInitialState,
  rideLimits,
  shakeSteer,
  SIM_CONSTANTS,
  simInputFromRide,
  stepSim,
} from '@phuot/shared';
import type {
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
  state: SimState;
  limits: RideLimits;
  params: MotorbikeParams;
  private readonly difficulty: DifficultyParams;
  private readonly baseParams: MotorbikeParams;
  private elapsedS = 0;
  private sincePublishS = 0;
  private recentEvents: TimedSimEvent[] = [];
  private readonly input: RideInput = { throttle: 0, brake: 0, steer: 0 };

  constructor(
    baseParams: MotorbikeParams,
    difficulties: Record<DifficultyId, DifficultyParams>,
    query: URLSearchParams,
    ride: RideState,
  ) {
    this.baseParams = baseParams;
    const id = query.get('difficulty');
    this.difficulty = difficulties[id === 'relaxed' || id === 'real' ? id : 'phuot'];
    const seed = Number(query.get('seed') ?? 1);
    this.state = createInitialState(this.difficulty, Number.isSafeInteger(seed) ? seed : 1, 6);
    // Play-test override, like ?km=, for quickly trying the out-of-fuel behavior.
    const fuel = query.get('fuel');
    if (fuel !== null && fuel.trim() !== '' && Number.isFinite(Number(fuel))) {
      this.state.fuelL = Math.max(0, Math.min(SIM_CONSTANTS.tankL, Number(fuel)));
    }
    this.limits = rideLimits(this.state);
    this.params = applyRideLimits(this.baseParams, this.limits);
    this.publish(ride);
  }

  steering(input: RideInput): RideInput {
    this.input.throttle = input.throttle;
    this.input.brake = input.brake;
    this.input.steer = shakeSteer(input.steer, this.limits.steerShake, this.elapsedS);
    return this.input;
  }

  commit(prev: RideState, next: RideState, dtS: number, grade: number, brake: number) {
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
        hasRaincoat: false,
        loadKg: 0,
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
