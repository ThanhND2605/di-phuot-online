import type { StorageResult } from './passport-storage';

export const KEEPSAKES_KEY = 'phuot-chibi:keepsakes:v1';

export function loadKeepsakes(): StorageResult<string[]> {
  throw new Error('T34 N4a not implemented');
}

export function addKeepsakes(_ids: readonly string[]): StorageResult<string[]> {
  void _ids;
  throw new Error('T34 N4a not implemented');
}
