import { useSyncExternalStore } from 'react';

export type Locale = 'vi' | 'en';
export const LOCALE_STORAGE_KEY = 'phuot.locale';

export function detectLocale(storageValue: unknown): Locale {
  if (storageValue === 'vi' || storageValue === 'en') return storageValue;
  return 'vi';
}

function readInitialLocale(): Locale {
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    // Storage can be unavailable or denied in private browsing.
  }
  return detectLocale(stored);
}

let locale = readInitialLocale();
const listeners = new Set<() => void>();

function updateDocumentLanguage() {
  if (typeof document !== 'undefined') document.documentElement.lang = locale;
}
updateDocumentLanguage();

export function getLocale(): Locale {
  return locale;
}

export function setLocale(value: unknown): void {
  if (value !== 'vi' && value !== 'en') throw new RangeError('Unsupported locale');
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, value);
  } catch {
    // The in-memory preference still works when persistence is unavailable.
  }
  locale = value;
  updateDocumentLanguage();
  listeners.forEach((listener) => listener());
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, getLocale, getLocale);
}
