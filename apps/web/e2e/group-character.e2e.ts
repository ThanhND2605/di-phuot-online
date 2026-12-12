import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { type CharacterLook, DEFAULT_CHARACTER_LOOK } from '@phuot/shared';
import { vi } from '../src/i18n/vi';

const world = (page: Page) => page.locator('[data-world-ready]');
async function expectLook(page: Page, attribute: string, userId: string, look: CharacterLook) {
  // Read actual peer Presence or applied model telemetry, never the local character store.
  await expect
    .poll(async () => JSON.parse((await world(page).getAttribute(attribute)) ?? '[]'), {
      timeout: 60_000,
    })
    .toContainEqual({ userId, look });
}

test('friends receive lobby character changes and retain them in 3D and group photos', async ({
  page: a,
  context,
}) => {
  test.setTimeout(300_000);
  await mkdir('screenshots', { recursive: true });
  await context.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  const b = await context.newPage();
  // Separate the spawns so the screenshot can distinguish the friend from the local rider.
  await a.goto('/?net=local&km=0.02&skipPrep=0&weather=clear');
  await b.goto('/?net=local&skipPrep=0&weather=clear');
  await a.getByRole('button', { name: vi['character.title'], exact: true }).click();
  const picker = a.locator('#character-picker');
  await picker.getByRole('button', { name: vi['character.female'], exact: true }).click();
  await picker.getByRole('button', { name: vi['character.hair.twin-buns'] }).click();
  await picker.getByRole('button', { name: vi['character.helmet.adventure'] }).click();
  const shirt = picker.getByRole('group', { name: vi['character.shirtColor'], exact: true });
  await shirt.getByRole('button', { name: vi['character.color.pink'], exact: true }).click();
  await a.getByRole('button', { name: vi['character.close'] }).click();
  for (const page of [a, b]) await page.getByRole('button', { name: vi['group.entry'] }).click();
  await a.getByLabel(vi['group.nickname']).fill('Minh');
  await a.getByRole('button', { name: vi['group.create'], exact: true }).click();
  const code = await a.getByTestId('room-code').innerText();
  const id = await a.evaluate(() => sessionStorage.getItem('phuot-chibi:local-user'));
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  if (!id) throw new Error('Missing host identity');
  await b.getByLabel(vi['group.nickname']).fill('Lan');
  await b.getByLabel(vi['group.code'], { exact: true }).fill(code);
  await b.getByRole('button', { name: vi['group.join'], exact: true }).click();
  await expect(a.getByTestId('member-count')).toHaveText('2/10 người', { timeout: 60_000 });
  const look: CharacterLook = {
    ...DEFAULT_CHARACTER_LOOK,
    gender: 'female',
    hairId: 'twin-buns',
    helmetId: 'adventure',
    shirtColor: 'pink',
  };
  await expectLook(b, 'data-member-looks', id, look);
  await a.getByRole('button', { name: vi['character.title'], exact: true }).click();
  await shirt.getByRole('button', { name: vi['character.color.mint'], exact: true }).click();
  await a.getByRole('button', { name: vi['character.close'] }).click();
  const changed: CharacterLook = { ...look, shirtColor: 'mint' };
  await expectLook(b, 'data-member-looks', id, changed);
  await a.getByRole('button', { name: vi['group.start'], exact: true }).click();
  for (const page of [a, b]) {
    await expect(page.getByTestId('group-banner')).toContainText(code, { timeout: 60_000 });
    for (let step = 0; step < 3; step++)
      await page.getByRole('button', { name: vi['prep.next'] + ' →', exact: true }).click();
    await page.getByRole('button', { name: vi['prep.start'] + ' →', exact: true }).click();
    await expect(world(page)).toHaveAttribute('data-world-ready', 'true', { timeout: 60_000 });
  }
  await expectLook(b, 'data-friend-looks', id, changed);
  await expect(world(b)).toHaveAttribute('data-friends', '1', { timeout: 60_000 });
  await b.keyboard.press('KeyN');
  const map = b.getByTestId('big-map');
  await expect(map).toHaveAttribute('data-big-map-status', 'ready', { timeout: 60_000 });
  await expect(map.locator('.big-map-friend-name')).toHaveText('Minh', { timeout: 60_000 });
  await expect(map.locator('.big-map-friend')).toHaveCSS('--friend-color', '#a5d9c2');
  await b.keyboard.press('Escape');
  await b.screenshot({ path: 'screenshots/group-character.png' });
  // Group photos reuse these same models; verify the applied look while posing and capturing.
  await a.getByRole('button', { name: vi['groupPhoto.start'], exact: true }).press('Enter');
  await expect(world(b)).toHaveAttribute('data-photo-mode', '1', { timeout: 60_000 });
  await a.getByRole('button', { name: '2 ' + vi['photo.vay-tay'], exact: true }).press('Enter');
  await expect(world(b)).toHaveAttribute('data-friend-poses', new RegExp(`${id}:vay-tay(?:,|$)`), {
    timeout: 60_000,
  });
  await expectLook(b, 'data-friend-looks', id, changed);
  await b.screenshot({ path: 'screenshots/group-character-photo.png' });
  const download = b.waitForEvent('download', { timeout: 60_000 });
  await a
    .getByRole('button', { name: vi['groupPhoto.shoot'].replace('{count}', '0/1'), exact: true })
    .press('Enter');
  expect((await download).suggestedFilename()).toMatch(/^phuot-chibi-.+\.png$/);
  await expect(b.getByTestId('photo-count')).toHaveText('1', { timeout: 60_000 });
  await expectLook(b, 'data-friend-looks', id, changed);
});
