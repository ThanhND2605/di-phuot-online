import type { GreetingPool } from '@phuot/shared';
import type { MessageKey } from '../i18n';
import { vi } from '../i18n/vi';

/** Translation key of one spoken line; greeting-key.test.ts keeps the texts and the rule in step. */
export function greetingKey(pool: GreetingPool, line: number): MessageKey {
  const key = `life.greeting.${pool}.${line}`;
  if (!isMessageKey(key)) throw new RangeError(`Missing greeting: ${key}`);
  return key;
}

const isMessageKey = (key: string): key is MessageKey => key in vi;
