import { rentalPoints } from '@phuot/content';
import {
  advance,
  AUTOPILOT_LOOKAHEAD_M,
  RIDE_ROAD_HALF_WIDTH_M,
  atRentalPoint,
  autopilotCommand,
  autopilotLaneM,
  exitToward,
  initSteerRide,
  junctionAhead,
  minTurnRadiusM,
  planSupportRide,
  routeFrameAt,
  supportWaitMin,
  type AutopilotSurroundings,
  type BikeShare,
  type ChooseExit,
  type JunctionExit,
  type MotorbikeParams,
  type NetPos,
  type NetRideState,
  type RoadNetwork,
  type TandemState,
  type TandemSave,
} from '@phuot/shared';

/** Lines to stop at and the gap to oncoming traffic on the way from a place. */
export type SurroundingsLookup = (from: NetPos, choose?: ChooseExit) => AutopilotSurroundings;

/** The taxi keeps to the middle of an empty road. */
const TAXI_LANE_M = 0;

export interface TandemBinding {
  state(): TandemState;
  publishBikeState(share: BikeShare): void;
  publishLoadKg?(kg: number): void;
  partnerLoadKg?(): number;
}

export class SupportRide {
  readonly plan;
  readonly waitMin: number;
  readonly readyAtClockMin: number;
  started = false;
  /** What the taxi stands or crawls behind right now. */
  waitingFor: '' | 'herd' | 'vehicle' = '';
  private readonly exits = new Map<string, JunctionExit | undefined>();

  constructor(
    network: RoadNetwork,
    ride: NetRideState,
    seed: number,
    clockMin: number,
    booking?: NonNullable<TandemSave['support']>,
  ) {
    // Restore the paid destination, even if another rental is now closer. No fare is charged here.
    const rentals = booking
      ? rentalPoints.filter((rental) => rental.id === booking.rentalId)
      : rentalPoints;
    this.plan = planSupportRide(network, ride, rentals);
    this.waitMin = supportWaitMin(seed).waitMin;
    this.readyAtClockMin = booking?.readyAtClockMin ?? clockMin + this.waitMin;
  }

  arrived(ride: NetRideState) {
    return this.plan !== null && atRentalPoint(ride, [this.plan.rental]) !== undefined;
  }

  steering(
    network: RoadNetwork,
    ride: NetRideState,
    params: MotorbikeParams,
    surroundings?: SurroundingsLookup,
  ) {
    this.waitingFor = '';
    const target = this.plan?.rental;
    if (!target || this.arrived(ride)) return { throttle: 0, brake: 1, steer: 0 };
    const pose =
      'x' in ride &&
      'y' in ride &&
      'headingRad' in ride &&
      typeof ride.x === 'number' &&
      typeof ride.y === 'number' &&
      typeof ride.headingRad === 'number'
        ? { ...ride, x: ride.x, y: ride.y, headingRad: ride.headingRad }
        : initSteerRide(network, ride);
    // Steering runs every frame. Road-distance searches belong only to a nearby
    // junction's first approach; cache its exit for the duration of this booking.
    const chooseExit: ChooseExit = (exits) => {
      const id = exits[0]?.junctionId;
      if (id === undefined) return undefined;
      if (!this.exits.has(id))
        this.exits.set(id, exitToward(network, exits, { ...target, dir: 1 }));
      return this.exits.get(id);
    };
    const around = surroundings?.(pose, chooseExit);
    const lane = { laneOffsetM: TAXI_LANE_M, roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M, ...around };
    const planned = autopilotCommand(pose, {
      network,
      params,
      gradeAt: (road, dist) => routeFrameAt(road.points, dist).grade,
      curvatureAt: (road, dist) => routeFrameAt(road.points, dist).curvaturePerM,
      stops: ride.segmentId === target.segmentId ? [target] : [],
      skipStopIds: new Set<string>(),
      chooseExit,
      ...lane,
    });
    this.waitingFor = planned.waitingFor?.cause ?? '';
    const command = planned.input;
    const junction = junctionAhead(network, ride, AUTOPILOT_LOOKAHEAD_M);
    if (junction) {
      const exit = chooseExit(junction.exits);
      const aim = advance(network, ride, 4 + 0.5 * ride.speedMps, () => exit).pos;
      const point = initSteerRide(network, { ...ride, ...aim, lateralM: autopilotLaneM(lane) });
      const dx = point.x - pose.x;
      const dy = point.y - pose.y;
      const right = dx * Math.cos(pose.headingRad) - dy * Math.sin(pose.headingRad);
      command.steer = Math.max(
        -1,
        Math.min(
          1,
          ((2 * right) / Math.max(1, dx * dx + dy * dy)) * minTurnRadiusM(ride.speedMps, params),
        ),
      );
    }
    return command;
  }
}
