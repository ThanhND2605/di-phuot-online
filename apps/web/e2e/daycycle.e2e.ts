import { expect, test } from '@playwright/test';

for (const [name, hour, drag] of [
  ['0630', 6.5, 437],
  ['0800', 8, 502],
  ['1200', 12, 0],
  ['1600', 16, 439],
  ['1750', 17 + 50 / 60, -475],
  ['1900', 19, 0],
  ['2100', 21, 0],
] as const) {
  test(`daycycle ${name}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(
      `/?km=${hour === 16 ? 46 : hour > 17 && hour < 18 ? 44 : 45}&hour=${Math.floor(hour)}&weather=clear`,
    );
    const world = page.locator('[data-world-ready]');
    await expect(world).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
    await page.keyboard.down('ArrowDown');
    if (hour === 12 && (await world.getAttribute('data-shadows')) === 'on') {
      await page.screenshot({ path: 'screenshots/sky-shadows-initial.png' });
    }
    await expect(world).toHaveAttribute('data-scenery-pending', '0', { timeout: 60_000 });
    if (!Number.isInteger(hour)) {
      await page.evaluate(async (minutes) => {
        const path = '/src/state/game-store.ts';
        const { useGameStore } = (await import(path)) as typeof import('../src/state/game-store');
        const state = useGameStore.getState();
        if (!state) throw new Error('Ride not initialized');
        state.session.state.clockMin = minutes;
      }, hour * 60);
    }
    if (drag) {
      await page.mouse.move(640, 300);
      await page.mouse.down();
      await page.mouse.move(640 + drag, 230, { steps: 12 });
      await page.mouse.up();
    }
    // The game clock keeps running in real time while scenery loads, so compare the sky with the
    // live game clock (time-lapse settled) and only bound the drift from the requested hour.
    await expect
      .poll(async () =>
        Math.abs(
          Number(await world.getAttribute('data-sky-clock')) -
            Number(await world.getAttribute('data-sim-clock-exact')),
        ),
      )
      .toBeLessThan(2);
    expect(Math.abs(Number(await world.getAttribute('data-sky-clock')) - hour * 60)).toBeLessThan(
      10,
    );
    await page.screenshot({ path: `screenshots/sky-${name}.png` });
    console.log(
      `${name}: FPS ${await page.getByTestId('fps').textContent()}, draws ${await world.getAttribute('data-draw-calls')}, detail ${await world.getAttribute('data-scenery-detail')}`,
    );
    if (hour === 12) {
      const detail = Number(await world.getAttribute('data-scenery-detail'));
      await expect(world).toHaveAttribute('data-shadows', detail === 1 ? 'on' : 'off');
      if (detail < 1)
        test.info().annotations.push({
          type: 'performance',
          description: 'Adaptive detail disabled shadows on this device.',
        });
    }
    if (hour === 21) await expect(world).toHaveAttribute('data-shadows', 'off');
  });
}

test('rain disables shadows', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?km=45&hour=12&weather=rain');
  await page.keyboard.down('ArrowDown');
  await expect(page.locator('[data-shadows]')).toHaveAttribute('data-shadows', 'off', {
    timeout: 30_000,
  });
});
