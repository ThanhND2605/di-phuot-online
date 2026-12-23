import type { StorageResult } from './passport-storage';
export const WORN_KEEPSAKES_KEY = 'phuot-chibi:keepsakes-worn:v1';
export function loadWornKeepsakes(): StorageResult<string[]> {
  throw new Error('not implemented');
}
export function saveWornKeepsakes(_ids: readonly string[]): StorageResult<string[]> {
  void _ids;

  throw new Error('not implemented');
}
