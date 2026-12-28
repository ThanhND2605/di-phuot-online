import { expect, test } from '@playwright/test';
import { vi } from '../src/i18n/vi';
import { openPrep } from './open-prep';

test('preparation hides ride HUD, then backpack traps focus and water works by keyboard', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await openPrep(page);
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 30000,
  });
  const next = page.getByRole('button', { name: vi['prep.next'] });
  const bagToggle = page.locator('.backpack-toggle');
  for (let step = 0; step < 4; step++) {
    await expect(page.getByTestId('hud-money')).toBeHidden();
    await expect(page.getByTestId('hud-upcoming')).toBeHidden();
    await expect(page.locator('.poi-prompts')).toBeHidden();
    await expect(bagToggle).toBeHidden();
    if (step === 2) {
      const addWater = page.getByTestId('item-water').getByRole('button', { name: /^Thêm/ });
      await addWater.click();
      await addWater.click();
    }
    if (step < 3) await next.click();
  }
  await page.getByRole('button', { name: vi['prep.start'] }).click();
  await expect(page.getByTestId('hud-money')).toBeVisible();
  await expect(page.getByTestId('hud-upcoming')).toBeVisible();
  await expect(page.locator('.poi-prompts')).toBeVisible();
  await expect(bagToggle).toBeVisible();
  const world = page.locator('[data-sim-hydration]');
  await page.keyboard.down('KeyW');
  await expect
    .poll(async () => Number(await world.getAttribute('data-sim-hydration')))
    .toBeLessThan(100);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('Tab');
  const bag = page.getByRole('dialog');
  await expect(bag).toBeVisible();
  const close = bag.getByRole('button', { name: vi['poi.close'], exact: true });
  const useWater = page.getByTestId('bag-water').getByRole('button', {
    name: vi['prep.use'],
    exact: true,
  });
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(useWater).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(useWater).toBeFocused();
  const hydration = Number(await world.getAttribute('data-sim-hydration'));
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('bag-water').locator('output')).toHaveText('1');
  await expect(world).toHaveAttribute('data-sim-hydration', String(Math.min(100, hydration + 40)));
  await page.keyboard.press('Escape');
  await expect(bag).toBeHidden();
  await expect(bagToggle).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(bag).toBeHidden();
  await bagToggle.click();
  await expect(bag).toBeVisible();
  await close.click();
  await expect(bag).toBeHidden();
});

test('Tab preserves HTML control navigation and does not open backpack over another dialog', async ({
  page,
}) => {
  await page.goto('/?km=0');
  await expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 30000,
  });
  await page.evaluate(() => {
    const controls = document.createElement('div');
    controls.innerHTML = '<input aria-label="Keyboard input"><button>Keyboard button</button>';
    document.body.append(controls);
  });
  const input = page.getByRole('textbox', { name: 'Keyboard input' });
  const button = page.getByRole('button', { name: 'Keyboard button' });
  await input.focus();
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.keyboard.press('Shift+Tab');
  await expect(input).toBeFocused();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.evaluate(() => {
    const dialog = document.createElement('dialog');
    dialog.textContent = 'Another dialog';
    document.body.append(dialog);
    dialog.showModal();
  });
  await page.keyboard.press('Tab');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.getByRole('dialog', { name: vi['prep.bag'] })).toBeHidden();
});
