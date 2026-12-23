import { afterEach, expect, it, vi } from 'vitest';
import { WORN_KEEPSAKES_KEY, loadWornKeepsakes, saveWornKeepsakes } from './keepsake-worn-storage';
const KEY = 'phuot-chibi:keepsakes-worn:v1';
function storage(raw?: string) {
  const entries = new Map<string, string>(raw === undefined ? [] : [[KEY, raw]]);
  const local = {
    getItem: vi.fn((key: string) => entries.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      entries.set(key, value);
    }),
  };
  vi.stubGlobal('window', { localStorage: local });
  return { entries, local };
}
afterEach(() => vi.unstubAllGlobals());
it('exports key', () => {
  expect(WORN_KEEPSAKES_KEY).toBe(KEY);
});
it('empty storage loads []', () => {
  const { local } = storage();
  expect(loadWornKeepsakes()).toEqual({ ok: true, value: [] });
  expect(local.setItem).not.toHaveBeenCalled();
});
it('round trips frozen ids and persists explicit empty choice', () => {
  const { entries } = storage();
  const ids = Object.freeze(['sticker-km-0', 'wrist-test']);
  expect(saveWornKeepsakes(ids)).toEqual({ ok: true, value: [...ids] });
  expect(entries.get(KEY)).toBe(JSON.stringify({ version: 1, ids: [...ids] }));
  expect(loadWornKeepsakes()).toEqual({ ok: true, value: [...ids] });
  expect(saveWornKeepsakes([])).toEqual({ ok: true, value: [] });
  expect(loadWornKeepsakes()).toEqual({ ok: true, value: [] });
});
it.each(['{broken', JSON.stringify({ version: 2, ids: [] })])('corrupt data %s', (raw) => {
  storage(raw);
  expect(loadWornKeepsakes()).toEqual({ ok: false, reason: 'corrupt' });
});
it('blocked reads report unavailable', () => {
  const { local } = storage();
  local.getItem.mockImplementation(() => {
    throw new Error('Denied');
  });
  expect(loadWornKeepsakes()).toEqual({ ok: false, reason: 'unavailable' });
});
it('blocked writes report write-failed', () => {
  const { local } = storage();
  local.setItem.mockImplementation(() => {
    throw new Error('Quota');
  });
  expect(saveWornKeepsakes(['sticker-km-0'])).toEqual({ ok: false, reason: 'write-failed' });
});
