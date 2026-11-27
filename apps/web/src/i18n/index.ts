import { en } from './en';
import { vi } from './vi';

import { getLocale } from './locale-store';
import type { Locale } from './locale-store';

export type { Locale } from './locale-store';
export type MessageKey = keyof typeof vi;

const messages = { vi, en };

export function t(key: MessageKey, locale: Locale = getLocale()): string {
  return messages[locale][key];
}
