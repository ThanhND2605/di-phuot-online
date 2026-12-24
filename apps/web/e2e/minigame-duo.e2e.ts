import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { POUND_CAKE_PLACE_IDS, SHUTTLECOCK_PLACE_IDS } from '@phuot/content';
import { vi } from '../src/i18n/vi';
import {
  expectNoErrors,
  openPlace,
  startTrip,
  stubExternal,
  watchErrors,
  worldReady,
} from './rhythm-helpers';

const storePath = '/src/state/game-store.ts';
const HOST = 'Minh';
const GUEST = 'Lan';

test.beforeEach(() => test.setTimeout(300_000));

/**
 * Hai tab cùng một cửa sổ: ?net=local nối chúng bằng BroadcastChannel, không cần Supabase.
 */
async function startGroup(host: Page, context: BrowserContext) {
  await stubExternal(context);
  const guest = await context.newPage();
  for (const page of [host, guest]) {
    watchErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/?net=local');
    await page.getByRole('button', { name: vi['group.entry'] }).click();
  }
  await host.getByLabel(vi['group.nickname']).fill(HOST);
  await host.locator('input[name="season"][value="hoa-dao"]').check({ force: true });
  await host.getByRole('button', { name: vi['group.create'], exact: true }).click();
  const code = (await host.getByTestId('room-code').textContent())!;
  await guest.getByLabel(vi['group.nickname']).fill(GUEST);
  await guest.getByLabel(vi['group.code'], { exact: true }).fill(code);
  await guest.getByRole('button', { name: vi['group.join'], exact: true }).click();
  await expect(host.getByTestId('member-count')).toHaveText('2/10 người');
  await host.getByRole('button', { name: vi['group.start'], exact: true }).click();
  for (const page of [host, guest]) {
    await expect(page.getByTestId('group-banner')).toContainText(code);
    await startTrip(page);
    await worldReady(page);
  }
  // Mùa do chủ phòng chọn; trò đánh yến chỉ có ở mùa này nên phải chắc chắn trước khi dựa vào nút.
  for (const page of [host, guest])
    expect(
      await page.evaluate(async (path) => {
        const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
        return useGameStore.getState()!.session.seasonId;
      }, storePath),
    ).toBe('hoa-dao');
  return guest;
}

/**
 * Người chơi tự động chạy trong trang: qua CDP thì độ trễ lớn hơn cả cửa sổ chấm.
 * Vẫn chỉ bấm khi nốt hiện "đúng lúc" trong DOM, nên không phụ thuộc hạt giống hay đồng hồ.
 */
async function autoplay(page: Page, limit = Infinity) {
  await page.evaluate((limit) => {
    const w = window as unknown as { __presses: number; __timer: number };
    window.clearInterval(w.__timer);
    w.__presses = 0;
    const seen = new Set<string>();
    const codes: Record<number, string[]> = { 1: ['Space'], 3: ['KeyA', 'KeyS', 'KeyD'] };
    w.__timer = window.setInterval(() => {
      const note = document.querySelector<HTMLElement>('[data-testid=rhythm-note][data-now=true]');
      const board = document.querySelector('.minigame-board');
      const rhythm = document.querySelector<HTMLElement>('.rhythm');
      if (!note || !board || !rhythm || seen.has(note.dataset.index!) || w.__presses >= limit)
        return;
      seen.add(note.dataset.index!);
      w.__presses++;
      board.dispatchEvent(
        new KeyboardEvent('keydown', {
          code: codes[Number(rhythm.dataset.lanes)]![Number(note.dataset.lane)],
          bubbles: true,
          cancelable: true,
        }),
      );
    }, 5);
  }, limit);
}

const presses = (page: Page) =>
  page.evaluate(() => (window as unknown as { __presses?: number }).__presses ?? 0);

const inviteCard = (page: Page) => page.getByTestId('duo-invite');
const named = (page: Page, key: 'minigame.duo.invite' | 'minigame.duo.cancel') =>
  page.getByRole('button', { name: vi[key] });

async function openIntro(page: Page, game: 'poundCake' | 'shuttlecock') {
  await page.getByRole('button', { name: new RegExp(vi[`minigame.${game}.play`]) }).click();
  await page.getByRole('checkbox', { name: new RegExp(vi['minigame.easy']) }).check();
}

test('pound cake: invite, cancel, accept, both win and play again', async ({
  page: host,
  context,
}) => {
  const guest = await startGroup(host, context);
  const place = POUND_CAKE_PLACE_IDS[0]!;
  for (const page of [host, guest]) await openPlace(page, place);

  await openIntro(host, 'poundCake');
  await named(host, 'minigame.duo.invite').click();
  await expect(named(host, 'minigame.duo.cancel')).toBeFocused();
  await expect(inviteCard(guest)).toContainText(
    vi['minigame.duo.offer.pound-cake'].replace('{name}', HOST),
  );
  await named(host, 'minigame.duo.cancel').click();
  await expect(inviteCard(guest)).toHaveCount(0);
  await expect(host.getByRole('button', { name: vi['minigame.start'] })).toBeFocused();

  await named(host, 'minigame.duo.invite').click();
  await expect(inviteCard(guest)).toBeVisible();
  await autoplay(host);
  await autoplay(guest);
  await inviteCard(guest).getByRole('button', { name: vi['minigame.duo.join'] }).click();
  for (const page of [host, guest]) await expect(page.locator('.rhythm')).toBeVisible();
  await expect(guest.getByRole('dialog')).toHaveAccessibleName(vi['minigame.poundCake.title']);

  for (const [page, friend] of [
    [host, GUEST],
    [guest, HOST],
  ] as const) {
    const result = page.locator('.minigame-result');
    await expect(result).toBeVisible({ timeout: 90_000 });
    await expect(result).toContainText(vi['minigame.grade.good']);
    await expect(result).toContainText(vi['minigame.duo.together'].replace('{name}', friend));
    await expect(result).toContainText(vi['minigame.poundCake.packed']);
  }
  // Mỗi người đã bấm đúng nốt của mình và chỉ nốt của mình (nốt chẵn/lẻ).
  // Máy render chậm có thể lỡ một hai nốt; "Khéo quá!" ở trên đã đòi ít nhất 16 nốt trúng.
  const total = (await presses(host)) + (await presses(guest));
  expect(total).toBeGreaterThanOrEqual(16);
  expect(total).toBeLessThanOrEqual(20);

  for (const page of [host, guest])
    await page.getByRole('button', { name: vi['minigame.continue'] }).click();
  // Về trạng thái rảnh: nút mời lại hiện ra cho ván sau.
  await host.getByRole('button', { name: new RegExp(vi['minigame.poundCake.play']) }).click();
  await expect(named(host, 'minigame.duo.invite')).toBeVisible();
  expect(await inviteCard(guest).count()).toBe(0);
  for (const page of [host, guest]) expectNoErrors(page);
});

test('shuttlecock: a friend leaving mid-round lets the other finish alone', async ({
  page: host,
  context,
}) => {
  const guest = await startGroup(host, context);
  const place = SHUTTLECOCK_PLACE_IDS[0]!;
  for (const page of [host, guest]) await openPlace(page, place);

  await openIntro(host, 'shuttlecock');
  await named(host, 'minigame.duo.invite').click();
  await expect(inviteCard(guest)).toContainText(
    vi['minigame.duo.offer.shuttlecock'].replace('{name}', HOST),
  );
  await autoplay(host);
  await autoplay(guest, 2);
  await inviteCard(guest).getByRole('button', { name: vi['minigame.duo.join'] }).click();
  for (const page of [host, guest]) await expect(page.locator('.rhythm')).toBeVisible();

  // Chờ tới khi máy chủ ván thật sự thấy kết quả nốt của bạn rồi mới rời: lúc đó mới là "giữa ván".
  await expect.poll(() => presses(guest), { timeout: 60_000 }).toBe(2);
  await expect(
    host
      .locator('[data-testid=rhythm-note][data-partner][data-verdict]:not([data-verdict=none])')
      .first(),
  ).toBeVisible({ timeout: 30_000 });
  await guest.getByRole('button', { name: vi['minigame.skip'] }).click();
  await expect(host.locator('.minigame-notice')).toContainText(
    vi['minigame.duo.left'].replace('{name}', GUEST),
  );
  await expect(guest.getByRole('dialog')).not.toHaveAccessibleName(
    vi['minigame.shuttlecock.title'],
  );
  await expect(
    guest.getByRole('button', { name: new RegExp(vi['minigame.shuttlecock.play']) }),
  ).toBeFocused();

  // Người ở lại vẫn chơi hết ván; nốt của bạn đã rời tính là trượt nên không đủ chuỗi để có danh hiệu.
  await expect(host.locator('.minigame-result')).toBeVisible({ timeout: 90_000 });
  await expect(host.locator('.minigame-result')).not.toContainText(vi['minigame.grade.good']);
  await host.getByRole('button', { name: vi['minigame.continue'] }).click();
  await expect(host.getByRole('dialog')).not.toHaveAccessibleName(vi['minigame.shuttlecock.title']);
  for (const page of [host, guest]) expectNoErrors(page);
});
