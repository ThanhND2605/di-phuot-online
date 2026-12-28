import { describe, expect, it } from 'vitest';
import {
  RENDER_SCALES,
  RenderScale,
  RenderYield,
  THROTTLE_WAIT_MS,
  YIELD_WAIT_MS,
  type PacedFrame,
} from './render-pace';

const frame = (frameMs: number, waitedMs = 0, drew = true): PacedFrame => ({
  frameMs,
  waitedMs,
  drew,
});

function run(
  pace: { sample(frame: PacedFrame): boolean },
  next: () => PacedFrame,
  seconds: number,
): number {
  let changes = 0;
  for (let t = 0; t < seconds * 1000;) {
    const paced = next();
    t += paced.frameMs;
    if (pace.sample(paced)) changes += 1;
  }
  return changes;
}

/** A device whose drawing takes `costMs`; the loop adds its wait while it yields. */
const device = (pace: RenderYield, costMs: () => number) => () => {
  const waitedMs = pace.active ? YIELD_WAIT_MS : 0;
  return frame(costMs() + waitedMs, waitedMs);
};

describe('RenderYield', () => {
  it('yields on a renderer that stays below 10 fps, and never stops while it is that slow', () => {
    const pace = new RenderYield();
    run(
      pace,
      device(pace, () => 330),
      4,
    );
    expect(pace.active).toBe(true);
    expect(
      run(
        pace,
        device(pace, () => 330),
        600,
      ),
    ).toBe(0);
  });

  it('gives the frame rate back once loading is over', () => {
    const pace = new RenderYield();
    run(
      pace,
      device(pace, () => 250),
      6,
    );
    expect(pace.active).toBe(true);
    run(
      pace,
      device(pace, () => 17),
      4,
    );
    expect(pace.active).toBe(false);
    expect(
      run(
        pace,
        device(pace, () => 17),
        600,
      ),
    ).toBe(0);
  });

  it('is not fooled by a tab that was hidden for minutes', () => {
    const pace = new RenderYield();
    for (let i = 0; i < 10; i++) {
      pace.sample(frame(120_000));
      run(pace, () => frame(17), 5);
      expect(pace.active).toBe(false);
    }
  });

  it('does not take a skipped draw for a fast device', () => {
    const pace = new RenderYield();
    run(pace, () => frame(400), 4);
    expect(pace.active).toBe(true);
    // Standing still, a software renderer draws once a second and only counts in between.
    let i = 0;
    run(pace, () => (i++ % 15 === 0 ? frame(450, YIELD_WAIT_MS) : frame(55, 50, false)), 120);
    expect(pace.active).toBe(true);
  });

  it('counts only the work when the paused game waits between frames', () => {
    const pace = new RenderYield();
    expect(run(pace, () => frame(THROTTLE_WAIT_MS + 17, THROTTLE_WAIT_MS), 60)).toBe(0);
  });

  it('changes its mind ever more rarely on a device that is slow only when it is not yielding', () => {
    const pace = new RenderYield();
    const swinging = device(pace, () => (pace.active ? 50 : 110));
    const first = run(pace, swinging, 60);
    run(pace, swinging, 300);
    expect(run(pace, swinging, 60)).toBeLessThan(first / 2);
  });
});

describe('RenderScale', () => {
  it('stays sharp at 60 fps', () => {
    const scale = new RenderScale();
    expect(run(scale, () => frame(16.7), 120)).toBe(0);
    expect(scale.value).toBe(1);
  });

  it('gives up pixels until the frames are quick enough, then stops', () => {
    const scale = new RenderScale();
    // 4 ms of fixed work and 21 ms of pixels at full size.
    const gpu = () => frame(Math.max(16.7, 4 + 21 * scale.value ** 2));
    run(scale, gpu, 6);
    expect(scale.value).toBe(0.85);
    expect(run(scale, gpu, 300)).toBe(0);
  });

  it('goes down to the last step on a very slow renderer and no further', () => {
    const scale = new RenderScale();
    run(scale, () => frame(20 + 400 * scale.value ** 2), 60);
    expect(scale.value).toBe(RENDER_SCALES.at(-1));
  });

  it('sharpens again when the scene gets lighter', () => {
    const scale = new RenderScale();
    let pixelsMs = 30;
    const gpu = () => frame(Math.max(16.7, 4 + pixelsMs * scale.value ** 2));
    run(scale, gpu, 10);
    expect(scale.value).toBeLessThan(1);
    pixelsMs = 8;
    run(scale, gpu, 90);
    expect(scale.value).toBe(1);
  });

  it('goes back to the sharp picture when the pixels are not what is slow', () => {
    const scale = new RenderScale();
    let blurredS = 0;
    run(
      scale,
      () => {
        if (scale.value < 1) blurredS += 0.03;
        return frame(30);
      },
      300,
    );
    expect(blurredS).toBeLessThan(20);
    expect(scale.exhausted).toBe(true);
  });

  it('looks past one step when the display hides its win behind the next refresh', () => {
    const scale = new RenderScale();
    const refresh = 1000 / 60;
    const gpu = () => frame(Math.ceil((4 + 24 * scale.value ** 2) / refresh) * refresh);
    run(scale, gpu, 10);
    expect(scale.value).toBe(0.72);
    expect(run(scale, gpu, 15)).toBe(0);
  });

  it('ignores the stalls of streaming', () => {
    const scale = new RenderScale();
    let i = 0;
    expect(run(scale, () => frame(i++ % 20 === 0 ? 180 : 16.7), 120)).toBe(0);
  });

  it('rarely swings when the next sharper step is just too slow', () => {
    const scale = new RenderScale();
    const gpu = () => frame(scale.value === 1 ? 22 : 16.7);
    run(scale, gpu, 600);
    expect(run(scale, gpu, 600)).toBeLessThanOrEqual(4);
  });

  it('ignores frames that were not drawn and the waits of the loop', () => {
    const scale = new RenderScale();
    expect(run(scale, () => frame(60, 50, false), 60)).toBe(0);
    expect(run(scale, () => frame(66, 50), 60)).toBe(0);
  });
});
