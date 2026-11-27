import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { parseRoadNetwork, sampleRouteAt } from '@phuot/shared';
import { mkdir } from 'node:fs/promises';
import networkJson from '../../../packages/content/networks/ha-giang.json' with { type: 'json' };
import { vi } from '../src/i18n/vi';

const world = (page: Page) => page.locator('[data-world-ready]');

async function startGroup(a: Page, context: BrowserContext, query: string, phuot = false) {
  const errors: string[] = [];
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  const b = await context.newPage();
  // The room seed controls group scenery; the URL seed only controls each client's solo session.
  await a.addInitScript(() => {
    const getRandomValues = crypto.getRandomValues.bind(crypto);
    Object.defineProperty(crypto, 'getRandomValues', {
      configurable: true,
      value: (values: Uint8Array<ArrayBuffer>) => {
        if (values.length === 4) {
          values.set([0, 0, 0, 1]);
          return values;
        }
        return getRandomValues(values);
      },
    });
  });
  // Observe the actual canvas label draw without requiring a production DOM label mirror.
  await b.addInitScript((status) => {
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text === status) document.documentElement.dataset.friendLabel = text;
      if (maxWidth === undefined) draw.call(this, text, x, y);
      else draw.call(this, text, x, y, maxWidth);
    };
  }, vi['group.activity.eating']);
  for (const page of [a, b]) {
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(
      `/?net=local&skipPrep=0&seed=1&hour=10&weather=clear${page === a ? query : ''}`,
    );
    await page.getByRole('button', { name: vi['group.entry'] }).click();
  }
  await a.getByLabel(vi['group.nickname']).fill('Minh');
  // Group preparation inherits the room difficulty and disables its own difficulty buttons.
  if (phuot) await a.getByRole('button', { name: vi['prep.phuot'], exact: true }).click();
  await a.getByRole('button', { name: vi['group.create'], exact: true }).click();
  const code = (await a.getByTestId('room-code').textContent())!;
  await b.getByLabel(vi['group.nickname']).fill('Lan');
  await b.getByLabel(vi['group.code'], { exact: true }).fill(code);
  await b.getByRole('button', { name: vi['group.join'], exact: true }).click();
  await expect(a.getByTestId('member-count')).toHaveText('2/10 người');
  await a.getByRole('button', { name: vi['group.start'], exact: true }).click();
  // Prepare both worlds before triggering A's short lived debug activity.
  for (const page of [b, a]) {
    await expect(page.getByTestId('group-banner')).toContainText(code);
    for (let step = 0; step < 3; step++)
      await page.getByRole('button', { name: vi['prep.next'] + ' →', exact: true }).click();
    await expect(world(page)).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
    await expect(world(page)).toHaveAttribute('data-scenery-pending', '0', { timeout: 60_000 });
    const seed = await page.evaluate(async (path) => {
      const store: typeof import('../src/state/game-store') = await import(path);
      return store.useGameStore.getState()!.session.group?.seed;
    }, '/src/state/game-store.ts');
    expect(seed).toBe(1);
  }
  await b.getByRole('button', { name: vi['prep.start'] + ' →', exact: true }).click();
  const id = (await a.evaluate(() => sessionStorage.getItem('phuot-chibi:local-user')))!;
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  await a.getByRole('button', { name: vi['prep.start'] + ' →', exact: true }).click();
  return { b, id, errors };
}

test('friend eating label and return to riding synchronize across tabs', async ({
  page: a,
  context,
}) => {
  test.setTimeout(180_000);
  await mkdir('screenshots', { recursive: true });
  const { b, id, errors } = await startGroup(a, context, '&cutscene=ngo-nuong&km=0.025');
  await expect(world(b)).toHaveAttribute('data-friend-activities', `${id}:eating`);
  await expect(b.locator('html')).toHaveAttribute('data-friend-label', vi['group.activity.eating']);
  await b.screenshot({ path: 'screenshots/group-friend-eating.png' });
  await a.keyboard.press('Space');
  await expect(world(b)).toHaveAttribute('data-friend-activities', `${id}:riding`, {
    timeout: 3000,
  });
  expect(errors).toEqual([]);
});

test('friend tree crash uses the shared fall animation', async ({ page: a, context }) => {
  test.setTimeout(180_000);
  await mkdir('screenshots', { recursive: true });
  const { b, id, errors } = await startGroup(a, context, '&tree=1', true);
  await expect(a.getByTestId('crash-banner')).toHaveAttribute('data-hit', 'tree', {
    timeout: 15_000,
  });
  // Keep A crashed while B receives the real collision, even when the spectator renders slowly.
  await a.evaluate(() => {
    const capturedAtMs = performance.now() + 700;
    Object.defineProperty(performance, 'now', { configurable: true, value: () => capturedAtMs });
  });
  await expect(world(b)).toHaveAttribute('data-friend-activities', `${id}:crash`);
  // Freeze B's animation only after synchronization; native timers and RAF keep rendering.
  await b.evaluate(() => {
    const capturedAtMs = performance.now() + 700;
    Object.defineProperty(performance, 'now', { configurable: true, value: () => capturedAtMs });
  });
  const network = parseRoadNetwork(networkJson);
  const positions = await Promise.all(
    [a, b].map(async (page) => {
      const data = await world(page).evaluate((element) => ({
        ...(element as HTMLElement).dataset,
      }));
      const segment = network.segments.find((entry) => entry.id === data.rideSegment)!;
      const point = sampleRouteAt(segment.points, Number(data.rideKm) * 1000);
      const lateral = Number(data.rideLateral);
      return {
        x: point.x + Math.cos(point.headingRad) * lateral,
        y: point.y - Math.sin(point.headingRad) * lateral,
        heading: Number(data.rideHeadingRad),
      };
    }),
  );
  const [friend, self] = positions;
  const angle = Math.atan2(friend!.x - self!.x, friend!.y - self!.y) - self!.heading;
  const yaw = Math.atan2(Math.sin(angle), Math.cos(angle));
  // The nearest debug tree can be on either shoulder; turn the spectator toward its actual position.
  await b.mouse.move(640, 550);
  await b.mouse.down();
  await b.mouse.move(640 + yaw / 0.006, 575);
  await b.mouse.up();
  // Hide the review overlay before the next rendered frame so it cannot cover the fallen bike.
  await b.addStyleTag({ content: '.poi-prompts { visibility: hidden; }' });
  // Allow the fall to reach its visible roll after the first synchronized crash frame.
  await b.waitForTimeout(700);
  await expect(world(b)).toHaveAttribute('data-friend-activities', `${id}:crash`);
  // Nearby stop prompts overlap the fallen bike; hide only that overlay in the review image.
  await b.screenshot({
    path: 'screenshots/group-friend-crash.png',
  });
  expect(errors).toEqual([]);
});

test('friend branch and reverse direction remain in telemetry beyond the display radius', async ({
  page: a,
  context,
}) => {
  test.setTimeout(180_000);
  const branch = networkJson.segments.find((segment) =>
    segment.stops.some((stop) => stop.name === 'Cột cờ Lũng Cú'),
  );
  if (!branch) throw new Error('Road network has no Lung Cu branch');
  const { b, id, errors } = await startGroup(
    a,
    context,
    `&segment=${encodeURIComponent(branch.id)}&dir=-1&km=1`,
  );
  await expect(world(b)).toHaveAttribute('data-friend-segments', `${id}:${branch.id}:-1`);
  expect(errors).toEqual([]);
});
