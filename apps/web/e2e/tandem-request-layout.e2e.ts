import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { vi } from '../src/i18n/vi';

const screenshots = 'screenshots/t39-4-4b';
const screens = [
  { width: 390, height: 844, touch: true, layout: 'upright' },
  { width: 360, height: 640, touch: true, layout: 'upright' },
  { width: 844, height: 390, touch: true, layout: 'sideways' },
  { width: 1280, height: 720, touch: false, layout: 'computer' },
];

async function pairedRide(a: Page, context: BrowserContext) {
  context.setDefaultTimeout(30_000);
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  const b = await context.newPage();
  for (const page of [a, b]) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/?net=local');
    await page.getByRole('button', { name: vi['group.entry'], exact: true }).click();
  }
  await a.getByLabel(vi['group.nickname']).fill('Minh');
  await a.getByRole('button', { name: vi['group.create'], exact: true }).click();
  const code = await a.getByTestId('room-code').innerText();
  await b.getByLabel(vi['group.nickname']).fill('Lan');
  await b.getByLabel(vi['group.code'], { exact: true }).fill(code);
  await b.getByRole('button', { name: vi['group.join'], exact: true }).click();
  await expect(a.locator('.group-members li')).toHaveCount(2);
  await a.getByRole('button', { name: vi['tandem.invite'], exact: true }).click();
  await a.getByRole('button', { name: vi['tandem.meFirst'], exact: true }).click();
  await b.getByRole('button', { name: vi['tandem.accept'], exact: true }).click();
  await a.getByRole('button', { name: vi['group.start'], exact: true }).click();
  for (const page of [a, b]) {
    for (let step = 0; step < 3; step++)
      await page.getByRole('button', { name: vi['prep.next'] }).click();
    await page.getByRole('button', { name: vi['prep.start'] }).click();
    await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 60_000,
    });
  }
  return b;
}

async function layoutProblems(page: Page) {
  return page.getByTestId('tandem-hud').evaluate((panel) => {
    const visible = (node: Element) => node.checkVisibility({ visibilityProperty: true });
    const buttons = Array.from(panel.querySelectorAll('button')).filter(visible);
    const card = panel.getBoundingClientRect();
    const problems: string[] = [];
    const obstacles = Array.from(
      document.querySelectorAll(
        '.touch-gas-button, .touch-brake, .poi-prompts button, .chat-window',
      ),
    )
      .filter(visible)
      .map((node) => ({ name: node.className, box: node.getBoundingClientRect() }));
    // The same protected rider region as ride-screen.e2e.ts, scaled by the camera's height.
    const wide = Math.max(innerWidth * 0.1, innerWidth < innerHeight ? innerHeight * 0.125 : 0);
    obstacles.push({
      name: 'rider',
      box: new DOMRect((innerWidth - wide) / 2, innerHeight * 0.45, wide, innerHeight * 0.2),
    });
    const overlaps = (a: DOMRect, b: DOMRect) =>
      a.left < b.right - 0.5 &&
      a.right > b.left + 0.5 &&
      a.top < b.bottom - 0.5 &&
      a.bottom > b.top + 0.5;
    for (const [index, button] of buttons.entries()) {
      const name = button.getAttribute('aria-label') ?? button.textContent;
      const box = button.getBoundingClientRect();
      if (box.width < 44 || box.height < 44) problems.push(`${name}: smaller than 44px`);
      if (
        box.left < card.left ||
        box.top < card.top ||
        box.right > card.right ||
        box.bottom > card.bottom
      )
        problems.push(`${name}: outside card`);
      if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight)
        problems.push(`${name}: outside viewport`);
      if (
        document
          .elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
          ?.closest('button') !== button
      )
        problems.push(`${name}: center intercepted`);
      for (const other of buttons.slice(index + 1))
        if (overlaps(box, other.getBoundingClientRect()))
          problems.push(`${name}: overlaps ${other.getAttribute('aria-label')}`);
      for (const obstacle of obstacles)
        if (overlaps(box, obstacle.box)) problems.push(`${name}: overlaps ${obstacle.name}`);
    }
    if (buttons.length === 0) problems.push('no visible buttons');
    return problems;
  });
}

async function press(target: Locator, touch: boolean) {
  if (touch) await target.tap();
  else await target.click();
}

async function checkRequest(page: Page, name: string) {
  const request = page.getByTestId('tandem-request');
  await expect(request).toBeVisible();
  await page.screenshot({ path: `${screenshots}/request-chat-${name}.png` });
  await test.info().attach(name, {
    contentType: 'application/json',
    body: JSON.stringify(
      await request.evaluate((article) => {
        const panel = article.parentElement!;
        const measure = (node: Element) => ({
          width: node.getBoundingClientRect().width,
          height: node.getBoundingClientRect().height,
          display: getComputedStyle(node).display,
          rows: getComputedStyle(node).gridTemplateRows,
          columns: getComputedStyle(node).gridTemplateColumns,
        });
        return {
          card: measure(panel),
          article: measure(article),
          text: measure(article.querySelector('p')!),
          buttons: Array.from(panel.querySelectorAll('button')).map((button) => ({
            name: button.getAttribute('aria-label'),
            ...measure(button),
          })),
        };
      }),
    ),
  });
  await expect.poll(() => layoutProblems(page)).toEqual([]);
  // Every action displaced by the question must also leave keyboard navigation.
  for (const sibling of await page
    .getByTestId('tandem-hud')
    .locator(':scope > :not(article)')
    .all())
    await expect(sibling).toHaveCSS('display', 'none');
  const accept = request.getByRole('button', { name: vi['tandem.accept'], exact: true });
  const decline = request.getByRole('button', { name: vi['tandem.decline'], exact: true });
  await accept.focus();
  await page.keyboard.press('Tab');
  await expect(decline).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(accept).toBeFocused();
}

for (const screen of screens) {
  for (const chat of [true, false]) {
    test.describe(`${screen.width}x${screen.height}, chat ${chat ? 'open' : 'closed'}`, () => {
      test.use({ hasTouch: screen.touch, isMobile: screen.touch });

      test('pending swaps leave every button reachable for passenger and driver', async ({
        page: a,
        context,
      }) => {
        test.setTimeout(240_000);
        await mkdir(screenshots, { recursive: true });
        const b = await pairedRide(a, context);
        for (const page of [a, b]) {
          await page.setViewportSize({ width: screen.width, height: screen.height });
          await expect(page.locator('.hud')).toHaveAttribute('data-layout', screen.layout);
          if (chat && page === b) await press(page.getByTestId('chat-toggle'), screen.touch);
        }
        const label = `${screen.width}x${screen.height}-${chat ? 'open' : 'closed'}`;
        const swap = (page: Page) =>
          page.getByRole('button', { name: vi['tandem.swap'], exact: true });
        const world = (page: Page) => page.locator('[data-world-ready]');

        // A drives first. A's request reaches the passenger, including the compact chat card.
        await press(swap(a), screen.touch);
        await checkRequest(b, `passenger-${label}`);
        await press(
          b.getByRole('button', { name: vi['tandem.decline'], exact: true }),
          screen.touch,
        );
        await expect(b.getByTestId('tandem-request')).toBeHidden();
        await expect(a.getByTestId('tandem-hud')).toContainText(vi['tandem.declined']);
        await expect(world(a)).toHaveAttribute('data-travel-pose', 'driver');
        await expect(world(b)).toHaveAttribute('data-travel-pose', 'passenger');
        await expect(swap(b)).toBeVisible();
        await expect(
          b.getByRole('button', { name: vi['tandem.dir.left'], exact: true }),
        ).toBeVisible();
        await expect(
          b.getByRole('button', { name: vi['tandem.emote.heart'], exact: true }),
        ).toBeVisible();
        await expect(
          b.getByRole('button', { name: vi['tandem.dismount'], exact: true }),
        ).toBeVisible();
        await expect.poll(() => layoutProblems(b)).toEqual([]);
        await press(swap(a), screen.touch);
        await checkRequest(b, `passenger-retry-${label}`);
        await press(
          b.getByRole('button', { name: vi['tandem.accept'], exact: true }),
          screen.touch,
        );
        await expect(b.getByTestId('tandem-request')).toBeHidden();
        await expect(world(a)).toHaveAttribute('data-travel-pose', 'passenger');
        await expect(world(b)).toHaveAttribute('data-travel-pose', 'driver');
        await expect(swap(a)).toBeVisible();
        for (const page of [a, b])
          await expect(page.getByTestId('tandem-swap-animation')).toBeHidden();

        // Now the passenger asks: the driver must be able to answer in every layout too.
        await press(swap(a), screen.touch);
        await checkRequest(b, `driver-${label}`);
        await press(
          b.getByRole('button', { name: vi['tandem.decline'], exact: true }),
          screen.touch,
        );
        await expect(b.getByTestId('tandem-request')).toBeHidden();
        await expect(a.getByTestId('tandem-hud')).toContainText(vi['tandem.declined']);
        await press(swap(a), screen.touch);
        await checkRequest(b, `driver-retry-${label}`);
        await press(
          b.getByRole('button', { name: vi['tandem.accept'], exact: true }),
          screen.touch,
        );
        await expect(b.getByTestId('tandem-request')).toBeHidden();
        await expect(world(a)).toHaveAttribute('data-travel-pose', 'driver');
        await expect(world(b)).toHaveAttribute('data-travel-pose', 'passenger');
        await expect(swap(b)).toBeVisible();
        await expect(
          b.getByRole('button', { name: vi['tandem.dir.left'], exact: true }),
        ).toBeVisible();
        await expect(
          b.getByRole('button', { name: vi['tandem.emote.heart'], exact: true }),
        ).toBeVisible();
        await expect(
          b.getByRole('button', { name: vi['tandem.dismount'], exact: true }),
        ).toBeVisible();
      });
    });
  }
}
