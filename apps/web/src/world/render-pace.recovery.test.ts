import { expect, it } from 'vitest';
import { RenderYield } from './render-pace';

/** Seconds of quick frames until the waits end, after ten seconds of frames this slow. */
function recoveryS(slowMs: number): number {
  const loop = new RenderYield();
  for (let ms = 0; ms < 10_000; ms += slowMs)
    loop.sample({ frameMs: slowMs, waitedMs: 0, drew: true });
  expect(loop.active).toBe(true);
  let ms = 0;
  for (; loop.active && ms < 120_000; ms += 70)
    loop.sample({ frameMs: 70, waitedMs: 50, drew: true });
  return ms / 1000;
}

it('comes back within seconds from loading, far later on a hopeless renderer', () => {
  expect(recoveryS(150)).toBeLessThan(7);
  expect(recoveryS(1000)).toBeGreaterThan(10);
  expect(recoveryS(1000)).toBeLessThan(60);
});

it('calls a device hopeless only when loading cannot explain it', () => {
  const after = (slowMs: number) => {
    const loop = new RenderYield();
    for (let i = 0; i < 40; i++) loop.sample({ frameMs: slowMs, waitedMs: 0, drew: true });
    return loop.hopeless;
  };
  expect([after(30), after(300), after(900)]).toEqual([false, false, true]);
});
