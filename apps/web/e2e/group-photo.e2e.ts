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
  test.setTimeout(240_000);
  const { b, bId } = await startGroup(a, context);
  const downloads: string[][] = [[], []];
  for (const [index, page] of [a, b].entries())
    page.on('download', (download) => downloads[index]!.push(download.suggestedFilename()));
  await expect(groupButton(b)).toHaveCount(0);
  await expect(groupButton(a)).toBeVisible();
  // Observe short-lived DOM states before clicking: world telemetry can arrive a slow frame later.
  for (const page of [a, b]) {
    await page.evaluate(
      ({ autoPose, poseText, friendPose }) => {
        const seen: string[] = [];
        let posed = false;
        const observer = new MutationObserver(() => {
          const overlay = document.querySelector('[data-photo-countdown]');
          const value = overlay?.getAttribute('data-photo-countdown');
          if (value && value !== seen.at(-1) && overlay?.getAttribute('role') === 'status') {
            seen.push(value);
            document.documentElement.dataset.photoCountdownHistory = seen.join(',');
          }
          if (overlay && autoPose && !posed) {
            const pose = Array.from(
              document.querySelectorAll<HTMLButtonElement>('.photo-option-row button'),
            ).find((button) => button.textContent?.includes(poseText));
            if (pose) {
              posed = true;
              // Exercise the real pose button as soon as it mounts, before slow actionability frames.
              pose.click();
            }
          }
          if (
            overlay &&
            friendPose &&
            document
              .querySelector('[data-world-ready]')
              ?.getAttribute('data-friend-poses')
              ?.split(',')
              .includes(friendPose)
          )
            document.documentElement.dataset.friendPosedInCountdown = 'true';
          if (seen.length && !overlay) observer.disconnect();
        });
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ['data-photo-countdown', 'data-friend-poses'],
        });
      },
      {
        autoPose: page === b,
        poseText: vi['photo.vay-tay'],
        friendPose: page === a ? `${bId}:vay-tay` : '',
      },
    );
  }
  await mkdir('screenshots', { recursive: true });
  // Click first: at CI frame rates actionability alone can outlast the 5 s countdown waits.
  await groupButton(a).click();
  await Promise.all([
    ...[a, b].map(async (page) => {
      await expect(page.locator('html')).toHaveAttribute(
        'data-photo-countdown-history',
        /^3(?:,|$)/,
      );
      await expect(world(page)).toHaveAttribute('data-photo-mode', '1');
      await expect(page.locator('html')).toHaveAttribute('data-photo-countdown-history', '3,2,1');
      await expect(countdown(page)).toHaveCount(0);
      if (page === a) {
        // Check the live cooldown before PNG encoding and screenshots can outlast it.
        await expect(groupButton(a)).toBeDisabled();
        await expect(groupButton(a)).toHaveAttribute('title', vi['groupPhoto.cooldown']);
      }
      await expect(page.getByTestId('photo-count')).toHaveText('1', { timeout: 20_000 });
    }),
    (async () => {
      await expect(countdown(a)).toBeVisible();
      await a.screenshot({ path: 'screenshots/group-photo-countdown.png' });
      await expect(world(a)).toHaveAttribute('data-friend-poses', new RegExp(`${bId}:vay-tay`));
      await expect(a.locator('html')).toHaveAttribute('data-friend-posed-in-countdown', 'true');
    })(),
  ]);
  // Re-render pose and filter controls after capture to catch accidental replay of the sequence.
  for (const page of [a, b]) {
    await page.getByRole('button', { name: vi['photo.nang-am'], exact: true }).click();
    await page.getByRole('button', { name: '3 ' + vi['photo.chu-v'], exact: true }).click();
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
  await expect(notice).toHaveCount(0, { timeout: 8000 });
  await expect(a.getByTestId('photo-count')).toHaveText('1', { timeout: 20_000 });
  await expect(world(b)).toHaveAttribute('data-photo-mode', '0');
  await expect(b.locator('.photo-mode')).toHaveCount(0);
  expect(downloads).toEqual([]);
});
