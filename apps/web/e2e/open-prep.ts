import { expect, type Page } from '@playwright/test';
import { vi } from '../src/i18n/vi';

/**
 * Sau khi tải hoặc tải lại "/": đưa trang tới màn chuẩn bị.
 * Mọi ca e2e đi qua đây, để khi có màn mở đầu chỉ phải sửa một chỗ.
 */
export async function enterPrep(page: Page): Promise<void> {
  // Máy CI vẽ bằng phần mềm nên lần tải đầu có thể rất chậm.
  await page.getByRole('button', { name: vi['title.prepare'], exact: true }).click({
    timeout: 60_000,
  });
  await expect(page.locator('.prep-screen')).toBeVisible({ timeout: 60_000 });
}

export async function openPrep(page: Page): Promise<void> {
  await page.goto('/');
  await enterPrep(page);
}
