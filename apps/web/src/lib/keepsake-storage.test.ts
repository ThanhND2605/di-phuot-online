import { afterEach, expect, it, vi } from 'vitest';
import { KEEPSAKES_KEY, loadKeepsakes, addKeepsakes } from './keepsake-storage';
import { clearSave, SAVE_KEY } from './save-storage';
const KEY = 'phuot-chibi:keepsakes:v1';
function storage(raw?: string) {
  const entries = new Map<string, string>(raw === undefined ? [] : [[KEY, raw]]);
  const local = {
    getItem: vi.fn((key: string) => entries.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      entries.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      entries.delete(key);
    }),
  };
  vi.stubGlobal('window', { localStorage: local });
  return { entries, local };
}
afterEach(() => vi.unstubAllGlobals());
it('exports the versioned key', () => {
  expect(KEEPSAKES_KEY).toBe(KEY);
});
it('loads absent data without writing', () => {
  const { local } = storage();
  expect(loadKeepsakes()).toEqual({ ok: true, value: [] });
  expect(local.setItem).not.toHaveBeenCalled();
});
const operations = [() => loadKeepsakes(), () => addKeepsakes(['new'])];
for (const run of operations) {
  it.each(['window', 'storage', 'getter', 'getItem'])(
    'returns unavailable for missing/blocked %s',
    (kind) => {
      const { local } = storage();
      if (kind === 'window') vi.stubGlobal('window', undefined);
      if (kind === 'storage') vi.stubGlobal('window', {});
      if (kind === 'getter')
        vi.stubGlobal('window', {
          get localStorage() {
            throw new Error('Denied');
          },
        });
      if (kind === 'getItem')
        local.getItem.mockImplementation(() => {
          throw new Error('Denied');
        });
      expect(run()).toEqual({ ok: false, reason: 'unavailable' });
    },
  );
}
it.each([
  '{broken',
  JSON.stringify({ version: 2, ids: [] }),
  JSON.stringify({ version: 1, ids: ['a', 'a'] }),
  JSON.stringify({ version: 1, ids: ['Bad'] }),
  JSON.stringify({ version: 1, ids: [], extra: true }),
])('reports corrupt without overwriting and add recovers: %s', (raw) => {
  const { entries, local } = storage(raw);
  expect(loadKeepsakes()).toEqual({ ok: false, reason: 'corrupt' });
  expect(entries.get(KEY)).toBe(raw);
  expect(local.setItem).not.toHaveBeenCalled();
  expect(local.removeItem).not.toHaveBeenCalled();
  expect(addKeepsakes(['new'])).toEqual({ ok: true, value: ['new'] });
  expect(entries.get(KEY)).toBe(JSON.stringify({ version: 1, ids: ['new'] }));
});
it('rereads latest data, preserves old unknown ids and appends distinct incoming ids', () => {
  const { entries } = storage(JSON.stringify({ version: 1, ids: ['removed'] }));
  expect(loadKeepsakes()).toEqual({ ok: true, value: ['removed'] });
  entries.set(KEY, JSON.stringify({ version: 1, ids: ['removed', 'other-tab'] }));
  const ids = Object.freeze(['new', 'removed', 'new']);
  expect(addKeepsakes(ids)).toEqual({ ok: true, value: ['removed', 'other-tab', 'new'] });
  expect(entries.get(KEY)).toBe(
    JSON.stringify({ version: 1, ids: ['removed', 'other-tab', 'new'] }),
  );
  expect(loadKeepsakes()).toEqual({ ok: true, value: ['removed', 'other-tab', 'new'] });
  expect(ids).toEqual(['new', 'removed', 'new']);
});
it('adds to absent storage and handles empty input', () => {
  storage();
  expect(addKeepsakes([])).toEqual({ ok: true, value: [] });
  expect(addKeepsakes(['new'])).toEqual({ ok: true, value: ['new'] });
});
it('reports write-failed and preserves old data', () => {
  const raw = JSON.stringify({ version: 1, ids: ['old'] });
  const { local, entries } = storage(raw);
  local.setItem.mockImplementation(() => {
    throw new Error('Quota');
  });
  expect(addKeepsakes(['new'])).toEqual({ ok: false, reason: 'write-failed' });
  expect(entries.get(KEY)).toBe(raw);
});
it.each(['', 'Bad slug', 'a_b'])('rejects %s before accessing storage', (id) => {
  const getter = vi.fn(() => {
    throw new Error('Storage touched');
  });
  vi.stubGlobal('window', {
    get localStorage() {
      return getter();
    },
  });
  expect(() => addKeepsakes([id])).toThrowError(/^Invalid keepsake collection/);
  expect(getter).not.toHaveBeenCalled();
});
it('clearSave preserves keepsakes', () => {
  const raw = JSON.stringify({ version: 1, ids: ['old'] });
  const { entries, local } = storage(raw);
  entries.set(SAVE_KEY, 'save');
  expect(clearSave()).toBe(true);
  expect(entries.has(SAVE_KEY)).toBe(false);
  expect(entries.get(KEY)).toBe(raw);
  expect(local.removeItem).toHaveBeenCalledExactlyOnceWith(SAVE_KEY);
});
