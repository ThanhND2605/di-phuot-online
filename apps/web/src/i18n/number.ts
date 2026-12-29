import { getLocale, type Locale } from './locale-store';

const tags: Record<Locale, string> = { vi: 'vi-VN', en: 'en-US' };

/** Viết số theo ngôn ngữ đang chọn: tiếng Việt là 1,5, tiếng Anh là 1.5. */
export function formatNumber(value: number, fractionDigits?: number, locale = getLocale()): string {
  return new Intl.NumberFormat(tags[locale], {
    minimumFractionDigits: fractionDigits ?? 0,
    maximumFractionDigits: fractionDigits ?? 2,
  }).format(value);
}
