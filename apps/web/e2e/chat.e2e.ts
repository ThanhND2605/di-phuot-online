import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { vi } from '../src/i18n/vi';

const world = (page: Page) => page.locator('[data-world-ready]');
async function send(page: Page, text: string) {
  await page.getByTestId('chat-input').fill(text);
  await page.getByTestId('chat-input').press('Enter');
}

test('two tabs keep lobby chat, unread messages and isolated riding controls', async ({
  page: a,
  context,
}) => {
  // Software rendering can run near 2 FPS; resume riding by distance, never speed.
  test.setTimeout(240_000);
  await mkdir('screenshots', { recursive: true });
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  const b = await context.newPage();
  for (const page of [a, b]) {
    page.setDefaultTimeout(30_000);
    await page.goto('/?net=local');
    await expect(page.getByTestId('chat-panel')).toHaveCount(0);
    await page.getByRole('button', { name: vi['group.entry'] }).click();
  }
  await a.getByLabel(vi['group.nickname']).fill('Minh');
  await a.getByRole('button', { name: vi['group.create'], exact: true }).click();
  const code = (await a.getByTestId('room-code').textContent())!;
  await b.getByLabel(vi['group.nickname']).fill('Lan');
  await b.getByLabel(vi['group.code'], { exact: true }).fill(code);
  await b.getByRole('button', { name: vi['group.join'], exact: true }).click();
  await expect(a.getByTestId('member-count')).toHaveText('2/10 người');
  await send(a, 'xin chào');
  const greeting = b.locator('.chat-message').filter({ hasText: 'xin chào' });
  await expect(greeting.locator('strong')).toHaveText('Minh');
  await b
    .getByRole('button', { name: vi['chat.sendReaction'].replace('{emoji}', '👍'), exact: true })
    .click();
  await expect(a.locator('.chat-message').filter({ hasText: '👍' }).locator('strong')).toHaveText(
    'Lan',
  );
  for (const page of [a, b]) {
    await expect(page.getByTestId('chat-panel')).toHaveAttribute('data-chat-count', '2');
  }
  await b.screenshot({ path: 'screenshots/chat-lobby.png', fullPage: true });
  await a.getByRole('button', { name: vi['group.start'], exact: true }).click();
  for (const page of [a, b]) {
    await expect(page.getByTestId('group-banner')).toContainText(code);
    for (let step = 0; step < 3; step++) {
      await page.getByRole('button', { name: vi['prep.next'] + ' →', exact: true }).click();
    }
    await page.getByRole('button', { name: vi['prep.start'] + ' →', exact: true }).click();
    await expect(page.locator('.prep-screen')).toBeHidden();
    await expect(world(page)).toHaveAttribute('data-world-ready', 'true', { timeout: 30_000 });
    await expect(page.getByTestId('chat-toggle')).toBeVisible();
  }
  // Enter on the driving surface opens chat without intercepting focused buttons.
  await a.getByTestId('game-canvas').click({ position: { x: 600, y: 200 } });
  await a.keyboard.press('Enter');
  await expect(a.getByTestId('chat-input')).toBeFocused();
  const km = await a.getByTestId('km').textContent();
  const speed = await world(a).getAttribute('data-ride-speed');
  await a.keyboard.type('wwww');
  await a.keyboard.down('ArrowUp');
  try {
    await a.waitForTimeout(1000);
  } finally {
    await a.keyboard.up('ArrowUp');
  }
  await a.keyboard.type('p');
  for (const key of [
    'a',
    's',
    'd',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'e',
    'm',
    'c',
    'Space',
  ]) {
    await a.keyboard.press(key);
  }
  await expect(a.getByTestId('km')).toHaveText(km!);
  await expect(world(a)).toHaveAttribute('data-ride-speed', speed!);
  await expect(a.locator('.photo-mode')).toHaveCount(0);
  await expect(a.getByRole('dialog')).toHaveCount(0);
  await a.keyboard.press('Tab');
  await expect(a.getByRole('dialog')).toHaveCount(0);
  await send(a, 'hẹn trên đường');
  await expect(b.getByTestId('chat-toggle').locator('.chat-badge')).toHaveText('1');
  await expect(b.locator('.chat-toast')).toContainText('Minh: hẹn trên đường');
  await b.getByTestId('chat-toggle').click();
  await expect(b.locator('.chat-badge')).toHaveCount(0);
  await expect(b.locator('.chat-message').filter({ hasText: 'xin chào' })).toBeVisible();
  await expect(b.locator('.chat-message').filter({ hasText: '👍' })).toBeVisible();
  await b.screenshot({ path: 'screenshots/chat-hud.png' });
  // Wait out earlier sends' real rate window, then exercise six UI submissions quickly.
  await a.waitForTimeout(10_100);
  const before = Number(await a.getByTestId('chat-panel').getAttribute('data-chat-count'));
  await a.getByTestId('chat-input').fill('');
  // Keyboard events avoid six actionability/scroll waits stretching beyond the rate window.
  for (let index = 1; index <= 6; index++) {
    await a.keyboard.insertText(`tin nhanh ${index}`);
    await a.keyboard.press('Enter');
  }
  await expect(a.locator('.chat-notice')).toHaveText(vi['chat.rateLimited']);
  for (const page of [a, b]) {
    await expect(page.getByTestId('chat-panel')).toHaveAttribute(
      'data-chat-count',
      String(before + 5),
    );
    await expect(page.locator('.chat-message').filter({ hasText: 'tin nhanh 6' })).toHaveCount(0);
  }
  await a.getByTestId('chat-input').press('Escape');
  await expect(a.getByTestId('chat-input')).toHaveCount(0);
  const stoppedKm = Number(await a.getByTestId('km').textContent());
  await a.keyboard.down('ArrowUp');
  try {
    await expect
      .poll(async () => Number(await a.getByTestId('km').textContent()), {
        timeout: 30_000,
      })
      .toBeGreaterThan(stoppedKm);
  } finally {
    await a.keyboard.up('ArrowUp');
  }
});
