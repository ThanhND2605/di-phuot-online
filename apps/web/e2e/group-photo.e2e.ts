import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { vi } from '../src/i18n/vi';

const world = (page: Page) => page.locator('[data-world-ready]');
const countdown = (page: Page) => page.locator('[data-photo-countdown]');
const groupButton = (page: Page) =>
  page.getByRole('button', { name: vi['groupPhoto.start'], exact: true });

async function startGroup(a: Page, context: BrowserContext, far = false) {
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  const b = await context.newPage();
  await a.goto('/?net=local');
  // Keep preparation open at the distant spawn so B can join the same lobby.
  await b.goto(far ? '/?net=local&km=3&skipPrep=0' : '/?net=local');
  for (const page of [a, b]) await page.getByRole('button', { name: vi['group.entry'] }).click();
  await a.getByLabel(vi['group.nickname']).fill('Minh');
  await a.getByRole('button', { name: vi['group.create'], exact: true }).click();
  const code = (await a.getByTestId('room-code').textContent())!;
  await b.getByLabel(vi['group.nickname']).fill('Lan');
  await b.getByLabel(vi['group.code'], { exact: true }).fill(code);
  await b.getByRole('button', { name: vi['group.join'], exact: true }).click();
  await expect(a.getByTestId('member-count')).toHaveText('2/10 người');
  await a.getByRole('button', { name: vi['group.start'], exact: true }).click();
  for (const page of [a, b]) {
    await expect(page.getByTestId('group-banner')).toContainText(code);
    for (let step = 0; step < 3; step++)
      await page.getByRole('button', { name: vi['prep.next'] + ' →', exact: true }).click();
    await page.getByRole('button', { name: vi['prep.start'] + ' →', exact: true }).click();
    await expect(page.locator('.prep-screen')).toBeHidden();
    await expect(world(page)).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
  }
  const aId = (await a.evaluate(() => sessionStorage.getItem('phuot-chibi:local-user')))!;
  const bId = (await b.evaluate(() => sessionStorage.getItem('phuot-chibi:local-user')))!;
  await expect.poll(() => a.getByTestId('km').textContent()).toBe('0.00');
  await expect.poll(() => b.getByTestId('km').textContent()).toBe(far ? '3.00' : '0.00');
  // Wait for network distance telemetry rather than a speed threshold or fixed delay.
  if (far) {
    // Distant models are culled from world telemetry; lag notices still read synced km.
    for (const page of [a, b])
      await expect(page.getByTestId('group-lag')).toContainText('3,0 km', { timeout: 15_000 });
  } else {
    await expect(world(b)).toHaveAttribute('data-friend-km', new RegExp(`${aId}:0[.]00(?:,|$)`));
    await expect(world(a)).toHaveAttribute('data-friend-km', new RegExp(`${bId}:0[.]00(?:,|$)`));
  }
  return { b, bId };
}

test('host invites both tabs to pose and captures exactly once per tab', async ({
  page: a,
  context,
}) => {
  test.setTimeout(300_000);
  const { b, bId } = await startGroup(a, context);
  const downloads: string[][] = [[], []];
  for (const [index, page] of [a, b].entries())
    page.on('download', (download) => downloads[index]!.push(download.suggestedFilename()));
  await expect(groupButton(b)).toHaveCount(0);
  await expect(groupButton(a)).toBeVisible();
  // Install before opening: CDP round trips must not consume the 60 s posing window.
  for (const page of [a, b]) {
    await page.evaluate(
      ({ readyText, cooldownText, posesText }) => {
        const seen: string[] = [];
        const data = document.documentElement.dataset;
        data.photoCountdownHistory = '';
        const sample = () => {
          const phase = document
            .querySelector('[data-group-photo-phase]')
            ?.getAttribute('data-group-photo-phase');
          if (phase === 'posing' && document.querySelector('[data-photo-mode="1"]'))
            data.observedPhotoPosing = 'true';
          const poses = document.querySelectorAll<HTMLButtonElement>(
            `[role="group"][aria-label="${posesText}"] button`,
          );
          if (
            phase === 'posing' &&
            document.querySelector('[data-group-photo-ready="true"]') &&
            poses.length > 0 &&
            Array.from(poses).every((button) => button.disabled)
          )
            data.observedReadyPoseLock = 'true';
          const overlay = document.querySelector('[data-photo-countdown][role="status"]');
          const value = overlay?.getAttribute('data-photo-countdown');
          if (value && value !== seen.at(-1)) {
            seen.push(value);
            data.photoCountdownHistory = seen.join(',');
          }
          if (overlay || phase === 'countdown') {
            data.observedPhotoCountdown = 'true';
            const ready = Array.from(
              document.querySelectorAll<HTMLButtonElement>('.group-photo-entry button'),
            ).find((button) => button.textContent === readyText);
            if (ready?.disabled) data.readyDisabledInCountdown = 'true';
          }
          const host = document.querySelector<HTMLButtonElement>(
            '.group-photo-entry button[data-ready-count]',
          );
          if (host?.disabled && host.title === cooldownText) data.observedPhotoCooldown = 'true';
          if (
            document.querySelector('[data-testid="photo-count"]')?.textContent === '1' &&
            phase === 'idle' &&
            !overlay &&
            (!host || data.observedPhotoCooldown === 'true')
          )
            observer.disconnect();
        };
        const observer = new MutationObserver(sample);
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
      },
      {
        readyText: vi['groupPhoto.unready'],
        cooldownText: vi['groupPhoto.cooldown'],
        posesText: vi['photo.poses'],
      },
    );
  }
  // Keyboard activation avoids waiting for two stable frames on a CPU-bound renderer.
  await groupButton(a).press('Enter');
  await b.getByRole('button', { name: '2 ' + vi['photo.vay-tay'], exact: true }).press('Enter');
  await b.getByRole('button', { name: vi['groupPhoto.ready'], exact: true }).press('Enter');
  const shoot = a.getByRole('button', {
    name: vi['groupPhoto.shoot'].replace('{count}', '1/1'),
    exact: true,
  });
  await Promise.all([
    expect(shoot).toHaveAttribute('data-ready-count', '1/1'),
    expect(world(a)).toHaveAttribute('data-friend-poses', new RegExp(`${bId}:vay-tay(?:,|$)`)),
  ]);
  await shoot.click();
  for (const page of [a, b]) {
    await expect(page.getByTestId('photo-count')).toHaveText('1', { timeout: 30_000 });
    await expect(countdown(page)).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator('html')).toHaveAttribute('data-observed-photo-posing', 'true');
    // Below 1 FPS, the 3 s overlay can expire between HUD updates without ever rendering.
    await expect(page.locator('html')).toHaveAttribute(
      'data-photo-countdown-history',
      /^(?:3,2,1|3,2|3,1|2,1|3|2|1)?$/,
    );
  }
  await expect(b.locator('html')).toHaveAttribute('data-observed-ready-pose-lock', 'true');
  // Only assert the guest lock if B rendered the overlay or countdown phase at all.
  // A stalled HUD can skip both; it cannot expose a ready button during an unseen countdown.
  if (await b.locator('html').getAttribute('data-observed-photo-countdown'))
    await expect(b.locator('html')).toHaveAttribute('data-ready-disabled-in-countdown', 'true');
  // Cooldown starts at Shoot, so its short visible window may end before CDP returns.
  await expect(a.locator('html')).toHaveAttribute('data-observed-photo-cooldown', 'true');
  // Re-render pose and filter controls after capture to catch accidental replay of the sequence.
  for (const page of [a, b]) {
    await page.getByRole('button', { name: vi['photo.nang-am'], exact: true }).click();
    await page.getByRole('button', { name: '3 ' + vi['photo.chu-v'], exact: true }).click();
    await expect(page.getByTestId('photo-count')).toHaveText('1');
  }
  // Document posing in a fresh, cancelled invitation after capture, outside open → Shoot.
  await expect(groupButton(a)).toBeEnabled({ timeout: 30_000 });
  await groupButton(a).click();
  await mkdir('screenshots', { recursive: true });
  for (const [page, role] of [
    [a, 'host'],
    [b, 'guest'],
  ] as const) {
    await expect(page.locator('[data-group-photo-phase]')).toHaveAttribute(
      'data-group-photo-phase',
      'posing',
    );
    await expect(world(page)).toHaveAttribute('data-photo-mode', '1');
    await page.screenshot({ path: `screenshots/group-photo-posing-${role}.png` });
  }
  await a.getByRole('button', { name: vi['groupPhoto.cancel'], exact: true }).click();
  for (const page of [a, b]) {
    await expect(page.locator('[data-group-photo-phase]')).toHaveAttribute(
      'data-group-photo-phase',
      'idle',
    );
    await expect(page.getByTestId('photo-count')).toHaveText('1');
  }
  expect(downloads.map((items) => items.length)).toEqual([1, 1]);
  for (const items of downloads) expect(items[0]).toMatch(/^phuot-chibi-.+\.png$/);
});

test('distant guest gets a notice without entering photo mode or capturing', async ({
  page: a,
  context,
}) => {
  test.setTimeout(120_000);
  const { b } = await startGroup(a, context, true);
  const downloads: string[] = [];
  b.on('download', (download) => downloads.push(download.suggestedFilename()));
  await groupButton(a).click();
  const notice = b
    .getByRole('status')
    .filter({ hasText: vi['groupPhoto.tooFar'].replace('{km}', '0.0') });
  await expect(notice).toBeVisible();
  await expect(world(b)).toHaveAttribute('data-photo-mode', '0');
  await expect(countdown(b)).toHaveCount(0);
  await a
    .getByRole('button', { name: vi['groupPhoto.shoot'].replace('{count}', '0/1'), exact: true })
    .click();
  await expect(a.getByTestId('photo-count')).toHaveText('1', { timeout: 20_000 });
  await expect(world(b)).toHaveAttribute('data-photo-mode', '0');
  await expect(b.locator('.photo-mode')).toHaveCount(0);
  expect(downloads).toEqual([]);
});

test('host cancels posing without downloading a photo', async ({ page: a, context }) => {
  test.setTimeout(240_000);
  const { b } = await startGroup(a, context);
  const downloads: string[] = [];
  for (const page of [a, b])
    page.on('download', (download) => downloads.push(download.suggestedFilename()));
  await groupButton(a).click();
  for (const page of [a, b])
    await expect(page.locator('[data-group-photo-phase]')).toHaveAttribute(
      'data-group-photo-phase',
      'posing',
    );
  await a.getByRole('button', { name: vi['groupPhoto.cancel'], exact: true }).click();
  for (const page of [a, b]) {
    await expect(page.locator('[data-group-photo-phase]')).toHaveAttribute(
      'data-group-photo-phase',
      'idle',
    );
    await expect(countdown(page)).toHaveCount(0);
    await expect(page.getByTestId('photo-count')).toHaveText('0');
  }
  expect(downloads).toEqual([]);
});
