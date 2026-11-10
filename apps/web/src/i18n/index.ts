import { en } from './en';
import { vi } from './vi';

export type Locale = 'vi' | 'en';
export type MessageKey = keyof typeof vi;

const messages = { vi, en };

export function t(key: MessageKey, locale: Locale = 'vi'): string {
  return messages[locale][key];
}
