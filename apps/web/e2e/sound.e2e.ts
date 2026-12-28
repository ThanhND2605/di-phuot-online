import { expect, test, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { vi } from '../src/i18n/vi';
import { en } from '../src/i18n/en';

declare global {
  interface Window {
    t35Audio: { ready: number; started: number; running: number; ended: number; lastAt: number };
  }
}

async function instrument(page: Page) {
  const bytes = [...(await readFile(new URL('../src/audio/files/horn.mp3', import.meta.url)))];
  await page.addInitScript((hornBytes) => {
    const buffers = new WeakSet<AudioBuffer>();
    const probe = { ready: 0, started: 0, running: 0, ended: 0, lastAt: 0 };
    window.t35Audio = probe;
    const NativeContext = window.AudioContext;
    window.AudioContext = class extends NativeContext {
      override decodeAudioData(
        bytes: ArrayBuffer,
        success?: DecodeSuccessCallback | null,
        failure?: DecodeErrorCallback | null,
      ): Promise<AudioBuffer> {
        const data = new Uint8Array(bytes);
        const horn =
          data.length === hornBytes.length &&
          data.every((value, index) => value === hornBytes[index]);
        return super.decodeAudioData(bytes).then(
          (buffer) => {
            if (horn) {
              buffers.add(buffer);
              probe.ready++;
            }
            success?.(buffer);
            return buffer;
          },
          (error: DOMException) => {
            failure?.(error);
            throw error;
          },
        );
      }
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args);
      if (this.buffer && buffers.has(this.buffer)) {
        probe.started++;
        if (this.context.state === 'running') probe.running++;
        probe.lastAt = Date.now();
        this.addEventListener(
          'ended',
          () => {
            probe.ended++;
          },
          { once: true },
        );
      }
    };
  }, bytes);
}
test.use({ hasTouch: true });

const count = (page: Page) => page.evaluate(() => window.t35Audio.started);
async function unlock(page: Page) {
  await page.locator('[data-testid="game-canvas"]').click({ position: { x: 220, y: 400 } });
  await expect
    .poll(() => page.evaluate(() => window.t35Audio.ready), { timeout: 60_000 })
    .toBeGreaterThan(0);
}
async function ready(page: Page) {
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 90_000,
  });
}
async function settings(page: Page) {
  await page.locator('.hud-menu-toggle').click();
  await page.getByRole('dialog').getByRole('button', { name: vi['hud.settings'] }).click();
}
async function setVolume(page: Page, name: string, value: string) {
  await page.getByRole('slider', { name }).fill(value);
}
async function budgetReady(page: Page) {
  await expect(page.getByRole('button', { name: vi['hud.honk'], exact: true })).toBeEnabled({
    timeout: 15_000,
  });
}
async function geometry(page: Page) {
  const result = await page.locator('.horn-entry').evaluate((horn) => {
    const box = horn.getBoundingClientRect();
    const selectors =
      '.hud-pinbar .hud-pin, .hud-dashboard, .hud-map, .hud-clock, .poi-prompts, .hud-upcoming, .music-playing-compact';
    const overlaps = Array.from(document.querySelectorAll(selectors))
      .filter((element) => {
        if (element === horn || !element.checkVisibility()) return false;
        const b = element.getBoundingClientRect();
        return (
          b.width &&
          b.height &&
          box.left < b.right &&
          box.right > b.left &&
          box.top < b.bottom &&
          box.bottom > b.top
        );
      })
      .map((element) => element.className);
    return {
      size: box.width >= 44 && box.height >= 44,
      inside: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight,
      overlaps,
    };
  });
  expect(result).toEqual({ size: true, inside: true, overlaps: [] });
}

async function captureHorn(page: Page, path: string) {
  const size = page.viewportSize();
  if (!size) throw new Error('Missing viewport size');
  // Resizing clears the WebGL surface before the next software-rendered frame.
  // This horizontal strip crosses the rider below the prompts and above the
  // dashboard. Wait for scene colours instead of capturing the uniform sky.
  await expect
    .poll(
      async () => {
        const strip = await page.screenshot({
          clip: {
            x: Math.floor(size.width * 0.2),
            y: Math.floor(size.height * 0.6),
            width: Math.floor(size.width * 0.6),
            height: 1,
          },
        });
        return page.evaluate(
          async (bytes) => {
            const bitmap = await createImageBitmap(
              new Blob([new Uint8Array(bytes)], { type: 'image/png' }),
            );
            const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
            const context = canvas.getContext('2d');
            if (!context) throw new Error('Missing screenshot decoding context');
            context.drawImage(bitmap, 0, 0);
            bitmap.close();
            const pixels = context.getImageData(0, 0, canvas.width, 1).data;
            for (let i = 4; i < pixels.length; i += 4) {
              if (
                pixels[i] !== pixels[0] ||
                pixels[i + 1] !== pixels[1] ||
                pixels[i + 2] !== pixels[2]
              )
                return true;
            }
            return false;
          },
          [...strip],
        );
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  await page.screenshot({ path });
}

test('solo horn, input gates, touch button and persisted sound buses', async ({ page }) => {
  test.setTimeout(240_000);
  await mkdir('screenshots', { recursive: true });
  await instrument(page);
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?km=0&weather=clear&skipPrep=1');
  await ready(page);
  await unlock(page);
  await page.keyboard.press('KeyH');
  await expect.poll(() => count(page)).toBe(1);
  expect(await page.evaluate(() => window.t35Audio.running)).toBe(1);
  // Keep all events in one browser task: even a software-rendered frame cannot
  // stretch four rapid presses beyond the rolling five-second window.
  await page.evaluate(() => {
    for (let i = 0; i < 4; i++)
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyH' }));
  });
  expect(await count(page)).toBe(3);
  await expect(page.locator('.horn-entry')).toBeDisabled();
  await budgetReady(page);
  // The button lights up again with the first free horn; three in a row need the whole window.
  await expect
    .poll(() => page.evaluate(() => Date.now() - window.t35Audio.lastAt), { timeout: 15_000 })
    .toBeGreaterThan(5000);
  const beforeBurst = await count(page);
  await page.evaluate(() => {
    for (let i = 0; i < 4; i++)
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyH' }));
  });
  expect(await count(page)).toBe(beforeBurst + 3);
  await expect(page.locator('.horn-entry')).toBeDisabled();
  await budgetReady(page);
  const beforeRepeat = await count(page);
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyH' }));
    for (let i = 0; i < 4; i++)
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyH', repeat: true }));
  });
  expect(await count(page)).toBe(beforeRepeat + 1);
  await settings(page);
  await expect(page.locator('.horn-entry')).toBeDisabled();
  await page.keyboard.press('KeyH');
  expect(await count(page)).toBe(beforeRepeat + 1);
  await setVolume(page, vi['hud.soundWorld'], '0.23');
  await setVolume(page, vi['hud.soundEffects'], '0.67');
  await page.keyboard.press('Escape');
  // A focused real input exercises event.target without adding a game test hook.
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.id = 'typing-probe';
    document.body.append(input);
    input.focus();
  });
  const typingCount = await count(page);
  await page.keyboard.press('KeyH');
  expect(await count(page)).toBe(typingCount);
  await page.evaluate(() => document.getElementById('typing-probe')?.remove());
  await budgetReady(page);
  const beforeButton = await count(page);
  await page.getByRole('button', { name: vi['hud.honk'], exact: true }).click();
  await expect.poll(() => count(page)).toBe(beforeButton + 1);
  await geometry(page);
  await captureHorn(page, 'screenshots/t35-horn-desktop.png');
  await page.setViewportSize({ width: 1280, height: 720 });
  await geometry(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await geometry(page);
  await budgetReady(page);
  const beforeMobile = await count(page);
  await page.getByRole('button', { name: vi['hud.honk'], exact: true }).tap();
  await expect.poll(() => count(page)).toBe(beforeMobile + 1);
  await captureHorn(page, 'screenshots/t35-horn-mobile.png');
  await page.reload();
  await ready(page);
  await settings(page);
  await expect(page.getByRole('slider', { name: vi['hud.soundWorld'] })).toHaveValue('0.23');
  await expect(page.getByRole('slider', { name: vi['hud.soundEffects'] })).toHaveValue('0.67');
  await page.getByRole('dialog').getByLabel(vi['hud.language']).selectOption('en');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: en['hud.honk'], exact: true })).toBeVisible();
});

test('nearby group member hears horn even with menu open', async ({ page: a, context }) => {
  test.setTimeout(240_000);
  const b = await context.newPage();
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  for (const page of [a, b]) {
    await instrument(page);
    await page.goto('/?net=local');
    await page.getByRole('button', { name: vi['group.entry'] }).click();
  }
  await a.getByLabel(vi['group.nickname']).fill('Minh');
  await a.getByRole('button', { name: vi['group.create'], exact: true }).click();
  const code = await a.getByTestId('room-code').textContent();
  if (!code) throw new Error('Missing room code');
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
    await ready(page);
    await unlock(page);
  }
  await expect(b.locator('[data-friends]')).toHaveAttribute('data-friends', '1', {
    timeout: 60_000,
  });
  await b.locator('.hud-menu-toggle').click();
  await expect(b.getByRole('dialog')).toBeVisible();
  await a.keyboard.press('KeyH');
  await expect.poll(() => count(a), { timeout: 30_000 }).toBe(1);
  await expect.poll(() => count(b), { timeout: 30_000 }).toBe(1);
  expect(await b.evaluate(() => window.t35Audio.running)).toBe(1);
  await expect.poll(() => b.evaluate(() => window.t35Audio.ended)).toBe(1);
  expect(await count(a)).toBe(1);
  await b.close();
});
