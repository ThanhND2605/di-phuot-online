import { rentalPoints } from '@phuot/content';
import {
  advance,
  AUTOPILOT_LOOKAHEAD_M,
  RIDE_ROAD_HALF_WIDTH_M,
  atRentalPoint,
  autopilotCommand,
  exitToward,
  initSteerRide,
  junctionAhead,
  minTurnRadiusM,
  planSupportRide,
  routeFrameAt,
  supportWaitMin,
  type BikeShare,
  type JunctionExit,
  type MotorbikeParams,
  type NetRideState,
  type RoadNetwork,
  type TandemState,
  type TandemSave,
} from '@phuot/shared';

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

  steering(network: RoadNetwork, ride: NetRideState, params: MotorbikeParams) {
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
    const command = autopilotCommand(pose, {
      network,
      params,
      roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
      gradeAt: (road, dist) => routeFrameAt(road.points, dist).grade,
      curvatureAt: (road, dist) => routeFrameAt(road.points, dist).curvaturePerM,
      stops: ride.segmentId === target.segmentId ? [target] : [],
      skipStopIds: new Set<string>(),
      laneOffsetM: 0,
    }).input;
    const junction = junctionAhead(network, ride, AUTOPILOT_LOOKAHEAD_M);
    // Steering runs every frame. Road-distance searches belong only to a nearby
    // junction's first approach; cache its exit for the duration of this booking.
    if (junction) {
      if (!this.exits.has(junction.junctionId)) {
        this.exits.set(
          junction.junctionId,
          exitToward(network, junction.exits, { ...target, dir: 1 }),
        );
      }
      const exit = this.exits.get(junction.junctionId);
      const aim = advance(network, ride, 4 + 0.5 * ride.speedMps, () => exit).pos;
      const point = initSteerRide(network, { ...ride, ...aim, lateralM: 0 });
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
