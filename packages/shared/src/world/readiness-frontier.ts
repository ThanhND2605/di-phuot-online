import type { NetPos } from '../network/position.ts';
/** Keep a rejected step in the readiness footprint until it has loaded.
 * A shorter frame must not shrink the footprint and briefly reopen the gate.
 * This only gates movement; callers still commit their current frame's step.
 */
export class ReadinessFrontier {
  private networkActive = false;
  private readonly networkPending: NetPos & { odometerM: number } = {
    segmentId: '',
    distM: 0,
    dir: 1,
    odometerM: 0,
  };

  requirePosition(position: NetPos & { odometerM: number }): NetPos & { odometerM: number } {
    // Segment distance can decrease or reset; only travelled distance orders rejected steps.
    if (!this.networkActive || position.odometerM > this.networkPending.odometerM) {
      this.networkPending.segmentId = position.segmentId;
      this.networkPending.distM = position.distM;
      this.networkPending.dir = position.dir;
      this.networkPending.odometerM = position.odometerM;
      this.networkActive = true;
    }
    return this.networkPending;
  }

  private pending: number | undefined;

  require(distanceM: number): number {
    this.pending = Math.max(this.pending ?? distanceM, distanceM);
    return this.pending;
  }

  resolve(ready: boolean): void {
    if (ready) {
      this.pending = undefined;
      this.networkActive = false;
    }
  }
}
