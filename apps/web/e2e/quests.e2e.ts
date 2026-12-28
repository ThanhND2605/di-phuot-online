import { expect, test, type Page, type Locator } from '@playwright/test';
import { vi } from '../src/i18n/vi';
import { t } from '../src/i18n';
import { quests, haGiangRoute } from '@phuot/content';
import { enterPrep, openPrep } from './open-prep';

const letter = quests.find((q) => q.id === 'thu-len-cao-nguyen')!;
const photo = quests.find((q) => q.id === 'nui-doi-cho-ba')!;
const btn = (page: Page, key: keyof typeof vi) =>
  page.getByRole('button', { name: vi[key], exact: true });
async function inScreen(page: Page, locator: Locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  const size = page.viewportSize()!;
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(size.width);
  expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
  return box!;
}
async function noticeFits(page: Page) {
  const notice = page.getByTestId('quest-notice');
  await expect(notice).toBeVisible();
  const box = await inScreen(page, notice);
  const credits = page.locator(
    (await page.locator('.photo-mode').isVisible())
      ? '.photo-attribution > span'
      : '.hud-credits > span',
  );
  await expect(credits).toBeVisible();
  await expect(credits).toHaveText(vi['world.attribution']);
  const creditBox = await inScreen(page, credits);
  for (const selector of [
    '.quest-notice-floating',
    '.poi-prompts',
    '.hud-dashboard',
    '[data-testid="hud-money"]',
  ]) {
    for (const element of await page.locator(selector).all()) {
      if (!(await element.isVisible())) continue;
      const b = await element.boundingBox();
      if (b)
        expect(
          creditBox.x >= b.x + b.width ||
            creditBox.x + creditBox.width <= b.x ||
            creditBox.y >= b.y + b.height ||
            creditBox.y + creditBox.height <= b.y,
        ).toBe(true);
    }
  }
  for (const selector of [
    '.hud-pinbar',
    '.hud-dashboard',
    '.hud-map',
    '.poi-prompts',
    '.photo-shutter',
    '.photo-heading button',
    '.hud-credits',
    '.photo-attribution',
    '[data-testid="hud-money"]',
  ]) {
    for (const other of await page.locator(selector).all()) {
      if (!(await other.isVisible())) continue;
      const b = await other.boundingBox();
      if (b)
        expect(
          box.x >= b.x + b.width ||
            box.x + box.width <= b.x ||
            box.y >= b.y + b.height ||
            box.y + box.height <= b.y,
        ).toBe(true);
    }
  }
  await inScreen(page, notice.getByRole('button', { name: vi['questUi.close'] }));
}
async function wallet(page: Page) {
  return page.evaluate(
    async (path) =>
      ((await import(path)) as typeof import('../src/state/game-store')).useGameStore.getState()!
        .sim.moneyVnd,
    '/src/state/game-store.ts',
  );
}
async function moveToDestination(page: Page) {
  await page.evaluate(async (path) => {
    const { useGameStore } = (await import(path)) as typeof import('../src/state/game-store');
    const s = useGameStore.getState()!;
    const target = s.session.content.quests.find((q) => q.id === 'thu-len-cao-nguyen')!.steps[0]!;
    const place = target.type === 'deliver' ? target.to : target.at;
    const stop = s.session.content
      .network!.segments.find((segment) => segment.id === place.segmentId)!
      .stops.find((stop) => stop.id === place.id)!;
    // Move the live simulation pose; every quest interaction uses the visible UI.
    Object.assign(s.session.rideState, { distM: stop.distM, speedMps: 0 });
    s.session.setHudOverlay('quests', true);
    s.session.setHudOverlay('quests', false);
  }, '/src/state/game-store.ts');
}
for (const mobile of [false, true])
  test(`quest journey ${mobile ? 'mobile' : 'desktop'}`, async ({ page }) => {
    test.setTimeout(180_000);
    page.setDefaultTimeout(20_000);
    await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    );
    await openPrep(page);
    await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
      timeout: 60_000,
    });
    for (let i = 0; i < 3; i++)
      await page.getByRole('button', { name: `${vi['prep.next']} →`, exact: true }).click();
    await page.getByRole('button', { name: `${vi['prep.start']} →`, exact: true }).click();
    await page.locator('.hud-menu-toggle').click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: new RegExp(vi['questUi.log']) })
      .click();
    await expect(page.getByTestId('quest-log')).toContainText(vi['questUi.empty']);
    await page.keyboard.press('KeyJ');
    await page
      .locator('.poi-prompts button')
      .filter({ hasText: haGiangRoute.stops.find((stop) => stop.id === letter.giver.id)!.name })
      .click();
    const offer = page.getByRole('button', {
      name: new RegExp(t('quest.thu-len-cao-nguyen.title')),
    });
    await offer.click();
    await expect(page.getByRole('dialog')).toContainText(
      vi['questUi.keepsake'].replace('{name}', t('keepsake.sticker-km-0')),
    );
    await inScreen(page, page.getByRole('dialog'));
    await page.screenshot({ path: `screenshots/t34-offer${mobile ? '-mobile' : ''}.png` });
    await btn(page, 'questUi.later').click();
    await offer.click();
    await btn(page, 'questUi.accept').click();
    await expect(page.getByText(vi['questUi.questCargo'], { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: new RegExp(vi['poi.travel']) })).toBeDisabled();
    await page.keyboard.press('Escape');
    await page.keyboard.press('KeyJ');
    await expect(page.getByTestId('quest-log')).toContainText(t('cargo.tui-thu'));
    await inScreen(page, page.getByTestId('quest-log'));
    await page.screenshot({ path: `screenshots/t34-log${mobile ? '-mobile' : ''}.png` });
    await page.keyboard.press('KeyJ');
    await page.keyboard.press('KeyN');
    await expect(page.getByTestId('big-map')).toHaveAttribute(
      'data-quest-marks',
      /target:ha-giang:cong-troi-quan-ba/,
    );
    const destination = haGiangRoute.stops.find((stop) => stop.id === photo.giver.id)!;
    const targetButton = page
      .getByTestId('big-map')
      .getByRole('button', { name: `★ ${t('quest.thu-len-cao-nguyen.title')}`, exact: true });
    await expect(targetButton).toBeEnabled();
    await inScreen(page, targetButton);
    for (
      let step = 0;
      step < 8 && !(await targetButton.evaluate((button) => button === document.activeElement));
      step++
    )
      await page.keyboard.press('Tab');
    await expect(targetButton).toBeFocused();
    await targetButton.click();
    await expect
      .poll(
        async () => {
          const center: number[] = JSON.parse(
            (await page.locator('.big-map-canvas').getAttribute('data-big-map-center')) ?? '[]',
          );
          return Math.hypot((center[0] ?? 0) - destination.lon, (center[1] ?? 0) - destination.lat);
        },
        { timeout: 15000 },
      )
      .toBeLessThan(0.001);
    await inScreen(page, page.locator('.big-map .quest-map-target'));
    if (!mobile) {
      await page.waitForTimeout(1500);
      await page.screenshot({ path: 'screenshots/t34-map.png' });
    }
    await page.keyboard.press('Escape');
    await page.reload();
    await enterPrep(page);
    await btn(page, 'prep.resume').click();
    await expect(page.locator('.prep-screen')).toBeHidden();
    await page.keyboard.press('KeyJ');
    await expect(page.getByTestId('quest-log')).toContainText(t('quest.thu-len-cao-nguyen.title'));
    await page.keyboard.press('Escape');
    await page.keyboard.press('KeyJ');
    await btn(page, 'questUi.abandon').click();
    await expect(btn(page, 'questUi.cancel')).toBeFocused();
    await expect(page.getByText(vi['questUi.confirm'], { exact: true })).toBeVisible();
    await btn(page, 'questUi.cancel').click();
    await expect(btn(page, 'questUi.abandon')).toBeFocused();
    await expect(page.getByTestId('quest-log')).toContainText(t('cargo.tui-thu'));
    await btn(page, 'questUi.abandon').click();
    await expect(btn(page, 'questUi.cancel')).toBeFocused();
    await btn(page, 'questUi.yes').click();
    await expect(page.getByTestId('quest-log')).toContainText(vi['questUi.empty']);
    await page.keyboard.press('Escape');
    await page
      .locator('.poi-prompts button')
      .filter({ hasText: haGiangRoute.stops.find((stop) => stop.id === letter.giver.id)!.name })
      .click();
    await page
      .getByRole('button', { name: new RegExp(t('quest.thu-len-cao-nguyen.title')) })
      .click();
    await btn(page, 'questUi.accept').click();
    await page.keyboard.press('Escape');
    await moveToDestination(page);
    await page
      .locator('.poi-prompts button')
      .filter({ hasText: haGiangRoute.stops.find((stop) => stop.id === photo.giver.id)!.name })
      .click();
    const before = await wallet(page);
    await page.getByRole('button', { name: new RegExp(vi['questUi.talk']) }).click();
    await expect(page.getByTestId('quest-notice')).toContainText(
      t('quest.thu-len-cao-nguyen.thanks'),
    );
    await expect(page.getByTestId('quest-notice')).toContainText(
      vi['questUi.keepsake'].replace('{name}', t('keepsake.sticker-km-0')),
    );
    expect(await wallet(page)).toBe(before + letter.rewardVnd);
    await expect(page.getByTestId('minimap-slot')).not.toHaveAttribute(
      'data-quest-marks',
      /target:ha-giang:cong-troi-quan-ba/,
    );
    expect(await page.evaluate(() => localStorage.getItem('phuot-chibi:keepsakes:v1'))).toContain(
      letter.keepsakeIds[0]!,
    );
    await page.screenshot({ path: `screenshots/t34-notice${mobile ? '-mobile' : ''}.png` });
    await page
      .getByTestId('quest-notice')
      .getByRole('button', { name: vi['questUi.close'], exact: true })
      .click();
    await page.getByRole('button', { name: new RegExp(t('quest.nui-doi-cho-ba.title')) }).click();
    await btn(page, 'questUi.accept').click();
    await page.keyboard.press('Escape');
    await page.keyboard.press('KeyJ');
    await expect(page.getByTestId('quest-log')).toContainText(t('quest.nui-doi-cho-ba.title'));
    await expect(page.getByTestId('quest-log')).not.toContainText(vi['questUi.carrying']);
    await expect(page.getByTestId('quest-log')).toContainText(
      vi['questUi.keepsake'].replace('{name}', t('keepsake.moc-khoa-qua-con')),
    );
    await page.keyboard.press('KeyJ');
    await page.keyboard.press('KeyP');
    const photoBefore = await wallet(page);
    await btn(page, 'photo.capture').click();
    await noticeFits(page);
    await page.screenshot({ path: `screenshots/t34-notice-photo${mobile ? '-mobile' : ''}.png` });
    expect(await wallet(page)).toBe(photoBefore + photo.rewardVnd);
    await btn(page, 'photo.exit').click();
    await noticeFits(page);
    await page.screenshot({ path: `screenshots/t34-notice${mobile ? '-mobile' : ''}.png` });
    await page
      .getByTestId('quest-notice')
      .getByRole('button', { name: vi['questUi.close'], exact: true })
      .click();
    expect(errors).toEqual([]);
  });
