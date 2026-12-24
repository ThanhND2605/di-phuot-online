import { expect, test, type Page } from '@playwright/test';
import { haGiangNetwork, haGiangPois, haGiangRoute } from '@phuot/content';
import { poiSegmentId, type SeasonId } from '@phuot/shared';
import { vi } from '../src/i18n/vi';

const storePath = '/src/state/game-store.ts';

/** Phím theo làn của từng trò nhịp, lấy từ bảng phím trong giao diện. */
export const laneKeys = {
  khen: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'],
  poundCake: ['Space'],
  shuttlecock: ['KeyA', 'KeyS', 'KeyD'],
} as const;
export type RhythmGame = keyof typeof laneKeys;

/** Chuỗi lỗi console của từng trang; mỗi ca phải kết thúc với danh sách rỗng. */
const consoleErrors = new Map<Page, string[]>();

export function watchErrors(page: Page) {
  const errors: string[] = [];
  consoleErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
}

export function expectNoErrors(page: Page) {
  expect(consoleErrors.get(page)).toEqual([]);
  consoleErrors.delete(page);
}

/**
 * Mạng ngoài làm ca chạy chậm, lỗi khi offline và không lặp lại được: bản đồ nền thay bằng style rỗng,
 * dự báo thời tiết thay bằng trời quang. Không dùng ?weather=clear vì tham số debug tắt save và kỷ vật.
 */
export async function stubExternal(target: Pick<Page, 'route'>) {
  await target.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await target.route('https://api.open-meteo.com/**', (route) => {
    const hourMs = 3_600_000;
    const first = Math.floor(Date.now() / hourMs) * hourMs - 24 * hourMs;
    const time = Array.from(
      { length: 24 * 6 },
      (_, hour) => new Date(first + hour * hourMs + 7 * hourMs).toISOString().slice(0, 13) + ':00',
    );
    return route.fulfill({
      json: {
        hourly: { time, precipitation: time.map(() => 0), weather_code: time.map(() => 0) },
      },
    });
  });
}

export const worldReady = (page: Page) =>
  expect(page.locator('[data-world-ready]')).toHaveAttribute('data-world-ready', 'true', {
    timeout: 60_000,
  });

export async function startTrip(page: Page) {
  for (let step = 0; step < 3; step++)
    await page.getByRole('button', { name: `${vi['prep.next']} →`, exact: true }).click();
  await page.getByRole('button', { name: `${vi['prep.start']} →`, exact: true }).click();
  await expect(page.locator('.prep-screen')).toBeHidden();
  await worldReady(page);
}

/** Chuyến đi thường (không có tham số debug) để save và tủ kỷ vật hoạt động như thật. */
export async function beginSolo(page: Page, season: SeasonId) {
  await stubExternal(page);
  await page.clock.install();
  await page.goto('/');
  await worldReady(page);
  await page.locator(`input[name="season"][value="${season}"]`).check();
  await startTrip(page);
}

/** Dời xe tới điểm dừng hoặc POI rồi mở menu, thay vì chạy cả đoạn đường. */
export async function openPlace(page: Page, id: string) {
  const stop = haGiangNetwork.segments
    .flatMap((segment) => segment.stops.map((entry) => ({ segmentId: segment.id, entry })))
    .find(({ entry }) => entry.id === id);
  const poi = haGiangPois.pois.find((entry) => entry.id === id);
  // Điểm dừng được ưu tiên: POI trùng id với điểm dừng không mở trò của điểm dừng.
  const place = stop ? stop.entry : poi;
  if (!place) throw new Error(`Không có địa điểm ${id}`);
  const segmentId = stop ? stop.segmentId : poiSegmentId(poi!, haGiangRoute.id);
  const open = () =>
    page.evaluate(
      async ({ path, segmentId, target }) => {
        const { useGameStore }: typeof import('../src/state/game-store') = await import(path);
        const { session } = useGameStore.getState()!;
        session.closeMenu();
        Object.assign(session.rideState, { segmentId, distM: target.distM, speedMps: 0 });
        session.openMenu(target);
        session.setHudOverlay('quests', true);
        session.setHudOverlay('quests', false);
      },
      { path: storePath, segmentId, target: place },
    );
  await open();
  // Thời tiết lúc vào chuyến có thể là mưa trước khi dự báo kịp về; hộp thoại đó chặn menu nên chọn đi tiếp rồi mở lại.
  const rain = page.getByRole('button', { name: vi['event.rain-start.ride'], exact: true });
  if (await rain.isVisible()) {
    await rain.click();
    await expect(rain).toBeHidden();
    await open();
  }
  await expect(page.getByRole('dialog')).toContainText(place.name);
}

/** Ghi lại số nốt trúng/trượt đang hiện để so sánh giữa các lần đọc. */
export const verdicts = (page: Page) =>
  page.evaluate(() => {
    const read = (value: string) =>
      document.querySelectorAll(`[data-testid=rhythm-note][data-verdict=${value}]`).length;
    return { hit: read('hit'), miss: read('miss') };
  });

export interface PlayOptions {
  game: RhythmGame;
  /** Chạm vào nút làn thay vì bấm phím. */
  touch?: boolean;
  /** Dừng sau chừng này lần bấm (mặc định bấm hết ván). */
  presses?: number;
}

/**
 * Chơi một ván bằng đồng hồ đóng băng: mỗi bước 100 ms rồi đọc nốt đang "đúng lúc" ngay trong DOM,
 * nên không phụ thuộc hạt giống hay FPS của máy. Trả về số lần bấm; ván xong khi bảng biến mất.
 */
export async function playRound(page: Page, { game, touch, presses = Infinity }: PlayOptions) {
  let pressed = 0;
  for (let elapsed = 0; elapsed < 90_000 && pressed < presses; elapsed += 100) {
    await page.clock.runFor(100);
    const board = await page.evaluate(() => {
      if (!document.querySelector('.rhythm')) return null;
      const note = document.querySelector<HTMLElement>('[data-testid=rhythm-note][data-now=true]');
      return { lane: note ? Number(note.dataset.lane) : -1 };
    });
    if (!board) return pressed;
    if (board.lane < 0) continue;
    if (touch) await page.locator('.rhythm-button').nth(board.lane).tap();
    else await page.keyboard.press(laneKeys[game][board.lane]!);
    pressed++;
  }
  return pressed;
}

/** Các kiểm tra bố cục chung cho ca 390 px: không tràn ngang, nút đủ to và nằm trọn trong màn hình. */
export async function expectFitsPhone(page: Page) {
  const dialog = page.getByRole('dialog');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  const pad = page.locator('.rhythm-button');
  const count = await pad.count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index++) {
    await expect(pad.nth(index)).toBeInViewport({ ratio: 1 });
    expect((await pad.nth(index).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await expect(dialog.getByRole('button', { name: vi['minigame.skip'] })).toBeInViewport({
    ratio: 1,
  });
}

/** Mỗi ca chơi nhịp mất vài trăm bước đồng hồ trên máy render phần mềm, nên cần hạn dài. */
export const slowCase = () => test.setTimeout(240_000);
