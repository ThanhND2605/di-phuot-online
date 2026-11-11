/** Keep a rejected forward step in the readiness footprint until it has loaded.
 * A shorter frame must not shrink the footprint and briefly reopen the gate.
 * This only gates movement; callers still commit their current frame's step.
 */
export class ReadinessFrontier {
  private pending: number | undefined;

  require(distanceM: number): number {
    this.pending = Math.max(this.pending ?? distanceM, distanceM);
    return this.pending;
  }

  resolve(ready: boolean): void {
    if (ready) this.pending = undefined;
  }
}
