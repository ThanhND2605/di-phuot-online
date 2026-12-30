import { expect, test, type Page } from '@playwright/test';
import { bikes } from '@phuot/content';
import { vi } from '../src/i18n/vi';
import { iconShapes } from '../src/ui/icon-shapes';

const world = (page: Page) => page.locator('[data-world-ready]');
const money = (amount: number) => `${amount.toLocaleString('vi-VN')} ${vi['poi.currency']}`;

test('two players complete tandem preparation, driving, swap, dismount, taxi and rejoin', async ({
  page: a,
  context,
}) => {
  test.setTimeout(480_000);
  // Software WebGL can run at 2–4 FPS. Wait for rendered state, including remote updates.
  const check = expect.configure({ timeout: 30_000 });
  context.setDefaultTimeout(30_000);
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  const b = await context.newPage();

  await test.step('A creates a room and invites B with A driving first', async () => {
    for (const page of [a, b]) {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto('/?net=local');
      await page.getByRole('button', { name: vi['group.entry'], exact: true }).click();
    }
    await a.getByLabel(vi['group.nickname']).fill('Minh');
    await a.getByRole('button', { name: vi['group.create'], exact: true }).click();
    await check(a.getByTestId('room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = await a.getByTestId('room-code').innerText();
    await b.getByLabel(vi['group.nickname']).fill('Lan');
    await b.getByLabel(vi['group.code'], { exact: true }).fill(code);
    await b.getByRole('button', { name: vi['group.join'], exact: true }).click();
    for (const page of [a, b]) await check(page.locator('.group-members li')).toHaveCount(2);
    await a.getByRole('button', { name: vi['tandem.invite'], exact: true }).click();
    await a.getByRole('button', { name: vi['tandem.meFirst'], exact: true }).click();
    await check(b.getByTestId('tandem-invitation')).toContainText('Minh');
    await b
      .getByTestId('tandem-invitation')
      .getByRole('button', { name: vi['tandem.accept'], exact: true })
      .click();
    for (const page of [a, b])
      await check(page.getByTestId('tandem-paired')).toContainText('Minh lái trước');
  });

  await test.step('the pair shares an Exciter and each pays half', async () => {
    const exciter = bikes.find((bike) => bike.id === 'exciter');
    if (!exciter) throw new Error('Exciter is missing from bike content');
    await a.getByRole('button', { name: vi['group.start'], exact: true }).click();
    for (const page of [a, b]) {
      await check(page.getByTestId('group-banner')).toBeVisible();
      await page.getByRole('button', { name: vi['prep.next'] + ' →', exact: true }).click();
    }
    await a.getByRole('button', { name: new RegExp(vi['prep.exciter']) }).click();
    for (const [page, share] of [
      [a, Math.ceil(exciter.rentalVnd / 2)],
      [b, Math.floor(exciter.rentalVnd / 2)],
    ] as const) {
      await check(page.getByTestId('tandem-bike')).toContainText(vi['prep.exciter']);
      await check(page.getByTestId('tandem-bike')).toContainText(
        vi['tandem.split']
          .replace('{share}', money(share))
          .replace('{total}', money(exciter.rentalVnd)),
      );
    }
    await check(b.locator('.prep-grid button')).toHaveCount(0);
    for (const page of [a, b]) {
      for (let step = 0; step < 2; step++)
        await page.getByRole('button', { name: vi['prep.next'] + ' →', exact: true }).click();
      await page.getByRole('button', { name: vi['prep.start'] + ' →', exact: true }).click();
      await check(page.locator('.prep-screen')).toBeHidden();
      await check(world(page)).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
    }
  });

  await test.step('B gives directions while A drives, then A stops', async () => {
    await check(world(a)).toHaveAttribute('data-travel-pose', 'driver');
    await check(world(b)).toHaveAttribute('data-travel-pose', 'passenger');
    await check(b.getByTestId('tandem-hud')).toContainText('Ngồi sau Minh');
    await check(b.locator('.hud-footer')).not.toContainText(vi['ride.controls']);
    await check(a.locator('.hud-footer')).toContainText(vi['ride.controls']);
    await b.getByRole('button', { name: vi['tandem.dir.left'], exact: true }).click();
    await check(a.getByTestId('tandem-arrow').locator('svg path').first()).toHaveAttribute(
      'd',
      iconShapes['turn-left'][0]!.d,
    );
    // Leave the rental origin so the taxi has a real journey after dismounting.
    await a.bringToFront();
    await a.keyboard.press('KeyL');
    await check
      .poll(async () => Number(await world(a).getAttribute('data-ride-km')), {
        timeout: 120_000,
      })
      .toBeGreaterThan(0.15);
    await a.keyboard.down('ArrowDown');
    try {
      await check
        .poll(async () => Number(await world(a).getAttribute('data-ride-speed')), {
          timeout: 60_000,
        })
        .toBe(0);
    } finally {
      await a.keyboard.up('ArrowDown');
    }
  });

  await test.step('A requests a swap and B accepts, becoming the driver', async () => {
    const swap = a.getByRole('button', { name: vi['tandem.swap'], exact: true });
    await check(swap).toBeEnabled();
    await swap.click();
    await check(b.getByTestId('tandem-request')).toContainText('Minh');
    await b
      .getByTestId('tandem-request')
      .getByRole('button', { name: vi['tandem.accept'], exact: true })
      .click();
    await check(world(b)).toHaveAttribute('data-travel-pose', 'driver');
    await check(world(a)).toHaveAttribute('data-travel-pose', 'passenger');
    await check(a.getByTestId('tandem-hud')).toContainText('Ngồi sau Lan');
    await check(b.getByTestId('tandem-hud')).not.toContainText('Ngồi sau');
    await check(b.locator('.hud-footer')).toContainText(vi['ride.controls']);
    await check(a.locator('.hud-footer')).not.toContainText(vi['ride.controls']);
    for (const page of [a, b]) await check(page.getByTestId('tandem-swap-animation')).toBeHidden();
  });

  await test.step('A dismounts and B keeps the bike alone', async () => {
    await a.getByRole('button', { name: vi['tandem.dismount'], exact: true }).click();
    const dialog = a.getByRole('dialog');
    await check(dialog).toContainText(vi['tandem.confirm']);
    await dialog.getByRole('button', { name: vi['tandem.confirmDismount'], exact: true }).click();
    await check(a.getByTestId('tandem-hud')).toContainText(vi['tandem.status.walking']);
    await check(world(a)).toHaveAttribute('data-travel-pose', 'walking');
    await check(world(b)).toHaveAttribute('data-travel-pose', 'solo');
    await check(b.getByRole('button', { name: vi['tandem.swap'], exact: true })).toHaveCount(0);
  });

  await test.step('A calls a taxi and fast forwards the wait', async () => {
    await a.getByRole('button', { name: vi['tandem.support'], exact: true }).click();
    await check(a.getByTestId('tandem-hud')).toContainText(vi['tandem.status.waiting-support']);
    await check(world(a)).toHaveAttribute('data-travel-pose', 'waiting-support');
    await a.getByRole('button', { name: vi['tandem.skipWait'], exact: true }).click();
    await check(a.getByTestId('tandem-hud')).toContainText(vi['tandem.status.support-ride']);
    await check(world(a)).toHaveAttribute('data-travel-pose', 'support-ride');
  });

  await test.step('A reloads and rejoins as a stranded player, never a bike driver', async () => {
    // Local transport needs a shared context, so both tabs share the group-save slot.
    // Pause B before A's pagehide writes the final snapshot; do not fabricate a save.
    await b.locator('.backpack-toggle').click();
    await a.reload();
    const card = a.getByTestId('group-rejoin-card');
    await check(card).toBeVisible({ timeout: 60_000 });
    await card.getByLabel(vi['group.nickname']).fill('Minh');
    await card.getByRole('button', { name: vi['group.rejoin'], exact: true }).click();
    await check(a.locator('.prep-screen')).toBeHidden();
    await check(world(a)).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
    await check(world(a)).toHaveAttribute('data-travel-pose', /^(walking|support-ride)$/);
    await check(a.getByTestId('tandem-hud')).toContainText(
      new RegExp(`${vi['tandem.status.walking']}|${vi['tandem.status.support-ride']}`),
    );
    await check(a.locator('.hud-footer')).not.toContainText(vi['ride.controls']);
    await check(world(b)).toHaveAttribute('data-travel-pose', 'solo');
  });
});
