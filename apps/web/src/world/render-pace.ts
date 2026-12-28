/** Waits between frames that the loop adds on purpose. They say nothing about the device. */
export const YIELD_WAIT_MS = 50;
export const THROTTLE_WAIT_MS = 200;

const WINDOW_MS = 3000;
const SHARE = 0.8;
const MIN_FRAMES = 5;
const OVERLOAD_MS = 100;
const RELIEF_MS = 60;
const PATIENCE_MAX = 20;
/**
 * Loading makes frames of about 300 ms. Beyond this a processor draws in place of a graphics card,
 * which will not get better, so its return takes far longer to earn.
 */
const HOPELESS_FRAME_MS = 450;
const HOPELESS_PATIENCE = 8;

export interface PacedFrame {
  /** Time since the previous frame. */
  frameMs: number;
  /** The part of it that the loop waited on purpose. */
  waitedMs: number;
  /** Whether the previous frame drew the scene; a skipped draw always looks fast. */
  drew: boolean;
}

/**
 * Leaves the main thread time for input and network on a renderer that cannot keep 10 fps.
 * The waits cost far more than they give on a device that was only busy loading, or whose tab
 * was hidden, so the rest is taken back as soon as the frames themselves are quick again.
 */
export class RenderYield {
  active = false;
  /** Far beyond what loading does to any device. */
  hopeless = false;
  private elapsedMs = 0;
  private frames = 0;
  private hits = 0;
  private costsMs = 0;
  private patience = 1;

  /** Returns true when `active` changed. */
  sample({ frameMs, waitedMs, drew }: PacedFrame): boolean {
    if (!drew) return false;
    const costMs = Math.max(0, frameMs - waitedMs);
    this.elapsedMs += frameMs;
    this.frames += 1;
    this.costsMs += costMs;
    if (this.active ? costMs < RELIEF_MS : costMs > OVERLOAD_MS) this.hits += 1;
    const windowMs = this.active ? WINDOW_MS * this.patience : WINDOW_MS;
    // Frames, not only time: one frame as long as the window is a hidden tab, not a slow device.
    if (this.elapsedMs < windowMs || this.frames < MIN_FRAMES) return false;
    const change = this.hits / this.frames > SHARE;
    const averageMs = this.costsMs / this.frames;
    this.elapsedMs = this.frames = this.hits = this.costsMs = 0;
    if (!change) return false;
    // A device on the edge would swing between both; each return takes longer to earn.
    if (this.active) this.patience = Math.min(PATIENCE_MAX, this.patience * 2);
    else if (averageMs > HOPELESS_FRAME_MS)
      this.patience = Math.max(this.patience, HOPELESS_PATIENCE);
    this.active = !this.active;
    this.hopeless = this.active && averageMs > HOPELESS_FRAME_MS;
    return true;
  }
}

/** Shares of the full pixel ratio. Below the last one text on signs falls apart. */
export const RENDER_SCALES = [1, 0.85, 0.72, 0.6] as const;
const LAST_STEP = RENDER_SCALES.length - 1;
const SCALE_WINDOW_MS = 2000;
/** Slower than 50 fps loses pixels; only a steady 57 fps earns them back. */
const SLOW_MS = 1000 / 50;
const QUICK_MS = 1000 / 57;
const QUICK_WINDOWS = 3;
/** The slowest tenth of a window is stalls of streaming, which pixels cannot help. */
const COUNTED = 0.9;
/** A step that wins less than this is not worth the blur: something else is slow. */
const WORTH = 0.93;
const HOLD_MAX_MS = 480_000;

/** Time during which a move that failed before is not tried again; longer after each failure. */
class Hold {
  private leftMs = 0;
  private nextMs: number;
  constructor(firstMs: number) {
    this.nextMs = firstMs;
  }
  get active(): boolean {
    return this.leftMs > 0;
  }
  pass(ms: number): void {
    this.leftMs = Math.max(0, this.leftMs - ms);
  }
  start(): void {
    this.leftMs = this.nextMs;
    this.nextMs = Math.min(HOLD_MAX_MS, this.nextMs * 2);
  }
}

/**
 * Trades sharpness for frames. The cost of a frame of this world lies in its pixels, so a few
 * percent less on each side buys more than taking trees away, and shows far less.
 */
export class RenderScale {
  private step = 0;
  private costs: number[] = [];
  private elapsedMs = 0;
  private quickWindows = 0;
  /** Where the present way down began, until it has paid off. */
  private trial: { fromMs: number; step: number } | undefined;
  private climbed = false;
  private readonly softer = new Hold(60_000);
  private readonly sharper = new Hold(20_000);

  get value(): number {
    return RENDER_SCALES[this.step]!;
  }

  /** Nothing more to win here: whatever is still slow needs another remedy. */
  get exhausted(): boolean {
    return this.step === LAST_STEP || this.softer.active;
  }

  /** Returns true when `value` changed. */
  sample({ frameMs, waitedMs, drew }: PacedFrame): boolean {
    this.softer.pass(frameMs);
    this.sharper.pass(frameMs);
    if (!drew) return false;
    const costMs = Math.max(0, frameMs - waitedMs);
    this.costs.push(costMs);
    this.elapsedMs += costMs;
    if (this.elapsedMs < SCALE_WINDOW_MS || this.costs.length < MIN_FRAMES) return false;
    const counted = this.costs
      .sort((a, b) => a - b)
      .slice(0, Math.max(1, Math.floor(this.costs.length * COUNTED)));
    const averageMs = counted.reduce((sum, ms) => sum + ms, 0) / counted.length;
    this.costs = [];
    this.elapsedMs = 0;
    return this.judge(averageMs);
  }

  private judge(averageMs: number): boolean {
    const { trial, climbed } = this;
    this.climbed = false;
    this.quickWindows = averageMs < QUICK_MS ? this.quickWindows + 1 : 0;
    if (averageMs <= SLOW_MS) {
      // Just gave these pixels up for a reason, so do not ask for them back at once.
      if (trial) this.sharper.start();
      this.trial = undefined;
      if (this.quickWindows < QUICK_WINDOWS || this.sharper.active) return false;
      this.quickWindows = 0;
      this.climbed = this.move(this.step - 1);
      return this.climbed;
    }
    if (climbed) this.sharper.start();
    else if (this.softer.active) return false;
    // A display that waits for its next refresh hides a small win: judge all the steps together.
    if (!trial || averageMs <= trial.fromMs * WORTH)
      this.trial = { fromMs: averageMs, step: this.step };
    else if (this.step === LAST_STEP) {
      this.trial = undefined;
      this.softer.start();
      return this.move(trial.step);
    }
    return this.move(this.step + 1);
  }

  private move(to: number): boolean {
    const step = Math.max(0, Math.min(LAST_STEP, to));
    if (step === this.step) return false;
    this.step = step;
    return true;
  }
}
