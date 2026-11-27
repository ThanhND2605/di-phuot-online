import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { vi } from '../src/i18n/vi';

const world = (page: Page) => page.locator('[data-world-ready]');

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function prepareGroup(a: Page, context: BrowserContext, debug: 'tree' | 'cliff') {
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
  const errors = [collectErrors(a), collectErrors(b)];
  for (const [page, query] of [
    [a, ''],
    [b, `&${debug}=1`],
  ] as const) {
    await page.goto(`/?net=local&skipPrep=0&hour=10&weather=clear&seed=1${query}`);
    await page.getByRole('button', { name: vi['group.entry'] }).click();
  }
  await a.getByLabel(vi['group.nickname']).fill('Minh');
  await a.getByRole('button', { name: vi['prep.phuot'], exact: true }).click();
  await a.getByRole('button', { name: vi['group.create'], exact: true }).click();
  const code = (await a.getByTestId('room-code').textContent())!;
  await b.getByLabel(vi['group.nickname']).fill('Lan');
  await b.getByLabel(vi['group.code'], { exact: true }).fill(code);
  await b.getByRole('button', { name: vi['group.join'], exact: true }).click();
  await expect(a.getByTestId('member-count')).toHaveText('2/10 người');
  await a.getByRole('button', { name: vi['group.start'], exact: true }).click();
  for (const page of [a, b]) {
    await expect(page.getByTestId('group-banner')).toContainText(code);
    for (let step = 0; step < 3; step++) {
      await page.getByRole('button', { name: vi['prep.next'] + ' →', exact: true }).click();
    }
    await expect(world(page)).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
    await expect(world(page)).toHaveAttribute('data-scenery-pending', '0', { timeout: 60_000 });
    const seed = await page.evaluate(async (path) => {
      const store: typeof import('../src/state/game-store') = await import(path);
      return store.useGameStore.getState()!.session.group?.seed;
    }, '/src/state/game-store.ts');
    expect(seed).toBe(1);
  }
  await a.getByRole('button', { name: vi['prep.start'] + ' →', exact: true }).click();
  // Establish idle presence before B's debug collision: initial activity is deliberately silent.
  await expect(world(a)).toHaveAttribute('data-friends', '1');
  await expect(world(b)).toHaveAttribute('data-friends', '1');
  return { b, errors };
}

test('friend crash is announced for five seconds without announcing self', async ({
  page: a,
  context,
}) => {
  // Two WebGL tabs can make preparation slow when other group tests share the machine.
  test.setTimeout(240_000);
  await mkdir('screenshots', { recursive: true });
  // Set phone width before the transient event so resizing cannot consume its lifetime.
  await a.setViewportSize({ width: 360, height: 800 });
  const { b, errors } = await prepareGroup(a, context, 'tree');
  // Measure the actual DOM lifetime in the browser, excluding slow driver/screenshot round trips.
  await a.evaluate(() => {
    const evidence = document.documentElement.dataset;
    const observer = new MutationObserver(() => {
      const notice = document.querySelector('[data-testid="friend-event"]');
      if (notice && evidence.friendEventShownAt === undefined) {
        evidence.friendEventShownAt = String(performance.now());
      } else if (!notice && evidence.friendEventShownAt !== undefined) {
        evidence.friendEventHiddenAt = String(performance.now());
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await b.getByRole('button', { name: vi['prep.start'] + ' →', exact: true }).click();
  await expect(b.getByTestId('crash-banner')).toHaveAttribute('data-hit', 'tree', {
    timeout: 15_000,
  });
  const notice = a.getByTestId('friend-event');
  // Check and capture together: serial browser round trips can consume a five-second toast.
  await Promise.all([
    expect(notice).toHaveText(vi['hud.friendCrash'].replace('{nickname}', () => 'Lan')),
    expect(b.getByTestId('friend-event')).toHaveCount(0),
    a.screenshot({ path: 'screenshots/group-friend-event.png' }),
  ]);
  // Real time verifies expiration without advancing the simulation or its collision clock.
  await expect(notice).toHaveCount(0, { timeout: 7000 });
  await expect(a.locator('html')).toHaveAttribute('data-friend-event-hidden-at', /.+/);
  const lifetime = await a.evaluate(() => {
    const evidence = document.documentElement.dataset;
    return Number(evidence.friendEventHiddenAt) - Number(evidence.friendEventShownAt);
  });
  expect(lifetime).toBeGreaterThanOrEqual(4500);
  expect(lifetime).toBeLessThanOrEqual(7000);
  await expect(b.getByTestId('friend-event')).toHaveCount(0);
  expect(errors.flat()).toEqual([]);
});

test('friend rescue is announced without announcing self', async ({ page: a, context }) => {
  // Two WebGL tabs can make preparation slow when other group tests share the machine.
  test.setTimeout(240_000);
  const { b, errors } = await prepareGroup(a, context, 'cliff');
  await b.getByRole('button', { name: vi['prep.start'] + ' →', exact: true }).click();
  await expect(b.getByTestId('rescue-overlay')).toBeVisible({ timeout: 15_000 });
  await expect(a.getByTestId('friend-event')).toHaveText(
    vi['hud.friendRescue'].replace('{nickname}', () => 'Lan'),
  );
  await expect(b.getByTestId('friend-event')).toHaveCount(0);
  expect(errors.flat()).toEqual([]);
});
