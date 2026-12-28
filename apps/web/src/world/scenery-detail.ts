import type { SceneryModel } from './scenery-models';

export const SCENERY_DETAIL_MIN = 0.25;
export const SLOW_FRAME_MS = 40;
const WINDOW_MS = 3000;
const SLOW_SHARE = 0.8;

/**
 * Whether the `ordinal`-th piece of a tile is drawn at this detail level. Only the repeated
 * filler (trees, shrubs, rocks) thins out; houses, fields and terraces are what make a place
 * recognisable, so they always stay.
 */
export function sceneryDetailKeeps(model: SceneryModel, ordinal: number, detail: number): boolean {
  if (model === 'house' || model === 'terrace' || model === 'corn') return true;
  return ordinal % 4 < Math.round(detail * 4);
}

/**
 * Lowers scenery detail on devices that cannot keep ~25 fps: 1 → 0.5 → 0.25. It only steps
 * down, and only when most frames of a 3 s window were slow, so a loading hitch on a fast
 * machine never thins the scenery and the level cannot oscillate.
 */
export class SceneryDetail {
  level = 1;
  private elapsedMs = 0;
  private frames = 0;
  private slow = 0;

  /** Takes everything away that may go; returns true when the level changed. */
  strip(): boolean {
    const changed = this.level > SCENERY_DETAIL_MIN;
    this.level = SCENERY_DETAIL_MIN;
    return changed;
  }

  /** Returns true when the level changed. */
  sample(frameMs: number): boolean {
    if (this.level <= SCENERY_DETAIL_MIN) return false;
    this.elapsedMs += frameMs;
    this.frames += 1;
    if (frameMs > SLOW_FRAME_MS) this.slow += 1;
    if (this.elapsedMs < WINDOW_MS) return false;
    const lower = this.slow / this.frames > SLOW_SHARE;
    this.elapsedMs = this.frames = this.slow = 0;
    if (lower) this.level /= 2;
    return lower;
  }
}
