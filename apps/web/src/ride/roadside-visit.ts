import { AUTOPILOT_STOP_WINDOW_M, roadsideVisitAt, SAVE_MAX_EVENT_SPOTS } from '@phuot/shared';
import type {
  AutopilotCommand,
  Choice,
  RideInput,
  RoadsideEventSpot,
  RoadsideVisit,
  VisitRider,
} from '@phuot/shared';

/**
 * The places beside the road for one rider: the one on offer, the way there, the open card and what
 * is used up. The session keeps the ride and the cards, so nothing here can outlive a reset.
 */
export class RoadsideVisits {
  private usedIds: readonly string[] = [];
  private offer: RoadsideVisit | undefined;
  private goal: RoadsideEventSpot | undefined;
  private arrived = false;
  private card: RoadsideEventSpot | undefined;
  private throttle = 0;
  private gasHeld = false;

  /** A trip begins, or comes back from its save. */
  reset(usedIds: readonly string[] = []): void {
    this.usedIds = usedIds;
    this.offer = this.card = undefined;
    this.leave();
  }

  /** The place the bike is on its way to. */
  get target(): RoadsideEventSpot | undefined {
    return this.goal;
  }
  /** The bike has come to a stop there. */
  get arrival(): RoadsideEventSpot | undefined {
    return this.arrived ? this.goal : undefined;
  }
  /** The open card belongs to a place, so it is not one that waits in the save. */
  get cardOpen(): boolean {
    return this.card !== undefined;
  }
  get saved(): readonly string[] {
    return this.usedIds.slice(-SAVE_MAX_EVENT_SPOTS);
  }

  /** What the button shows. On the way it stays, though a slow bike is offered less and less. */
  look(spots: readonly RoadsideEventSpot[], rider: VisitRider): RoadsideVisit | undefined {
    if (this.goal) this.offer = { spot: this.goal, here: false };
    else this.offer = spots.length ? roadsideVisitAt(spots, rider, this.usedIds) : undefined;
    return this.offer;
  }

  /** The button does what it last showed. Returns the place when its card can open at once. */
  press(pedalDown: boolean): RoadsideEventSpot | undefined {
    if (this.goal) this.leave();
    else if (this.offer?.here) return this.offer.spot;
    else {
      this.goal = this.offer?.spot;
      this.gasHeld = pedalDown || this.throttle > 0;
    }
    return undefined;
  }

  leave(): void {
    this.goal = undefined;
    this.arrived = false;
  }

  /** Ends the way there once it can no longer lead to the place; no rider while the ride pauses. */
  check(rider: VisitRider | undefined): void {
    const { goal } = this;
    if (!goal) return;
    const goesOn =
      rider !== undefined &&
      rider.canStop &&
      rider.segmentId === goal.segmentId &&
      (goal.distM - rider.distM) * rider.dir >= -AUTOPILOT_STOP_WINDOW_M;
    if (!goesOn) this.leave();
  }

  /**
   * Gas means riding on, but most riders still hold it when they press the button. The key is
   * smoothed, so only a value that falls says it is up, and only then can a rise be a new wish.
   */
  feelGas(throttle: number): void {
    if (throttle === 0 || throttle < this.throttle) this.gasHeld = false;
    else if (throttle > this.throttle && !this.gasHeld) this.leave();
    this.throttle = throttle;
  }

  /** One step on the way: the pedals of the autopilot, and the rider may always brake harder. */
  ride(command: AutopilotCommand, rider: RideInput): Pick<RideInput, 'throttle' | 'brake'> {
    this.arrived = command.arrived?.kind === 'stop';
    if (command.arrived?.kind === 'deadEnd') this.leave();
    return {
      // Fades with the brake: its smoothed tail must not hold the bike long after the key is up.
      throttle: command.input.throttle * (1 - rider.brake),
      brake: Math.max(command.input.brake, rider.brake),
    };
  }

  open(spot: RoadsideEventSpot): void {
    this.leave();
    this.card = spot;
  }

  /** Whoever only said no may come back; anything that gave or cost something was the visit. */
  close({ effects, requires = [] }: Choice): void {
    if (this.card && effects.length + requires.length > 0)
      this.usedIds = [...this.usedIds, this.card.id];
    this.card = undefined;
  }
}
