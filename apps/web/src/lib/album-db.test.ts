import { ALBUM_MAX_PHOTOS, type PhotoMeta } from '@phuot/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const blob = new Blob(['png'], { type: 'image/png' });
function meta(id: string, createdAt = 1): PhotoMeta {
  return {
    id,
    createdAt,
    tripId: 'trip-1',
    clockMin: 360,
    distM: 0,
    stopId: null,
    poseId: 'ngoi-xe',
    filterId: 'goc',
    frameId: 'khong-khung',
    width: 800,
    height: 600,
  };
}

function fakeDatabase(records: unknown[] = [], failure?: 'transaction' | 'request' | 'hang') {
  const values = [...records];
  const store = {
    getAll: () => ({ result: [...values] }),
    put: (record: unknown) => {
      values.push(record);
      return { result: 'id' };
    },
    delete: (id: string) => {
      const index = values.findIndex(
        (value) => typeof value === 'object' && value !== null && 'id' in value && value.id === id,
      );
      if (index >= 0) values.splice(index, 1);
      return { result: undefined };
    },
  };
  const close = vi.fn();
  const database = {
    close,
    transaction: () => {
      if (failure === 'transaction') throw new Error('Storage denied');
      const transaction = {
        oncomplete: () => {},
        onerror: () => {},
        onabort: () => {},
        abort: () => transaction.onabort(),
        objectStore: () => store,
      };
      if (failure !== 'hang')
        queueMicrotask(() =>
          failure === 'request' ? transaction.onerror() : transaction.oncomplete(),
        );
      return transaction;
    },
  };
  const open = () => {
    const request = {
      result: database,
      onsuccess: () => {},
      onerror: () => {},
      onblocked: () => {},
    };
    queueMicrotask(() => request.onsuccess());
    return request;
  };
  vi.stubGlobal('indexedDB', { open });
  return { values, close };
}

beforeEach(() => {
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('album database', () => {
  it('keeps a sorted memory album, deletes, rejects duplicates before full, and never mutates input', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const db = await import('./album-db');
    expect(await db.loadAlbum()).toEqual({ photos: [], persisted: false });
    const initial = [{ meta: meta('late', 20), blob }];
    const saved = await db.savePhoto(initial, meta('early', 10), blob);
    if (!saved.ok) throw new Error('Expected memory save');
    expect(saved.persisted).toBe(false);
    expect(saved.photos.map((p) => p.meta.id)).toEqual(['early', 'late']);
    expect(initial.map((p) => p.meta.id)).toEqual(['late']);
    expect((await db.loadAlbum()).photos).toEqual(saved.photos);
    expect(await db.savePhoto(saved.photos, meta('early'), blob)).toEqual({
      ok: false,
      reason: 'duplicate',
    });
    const removed = await db.deletePhoto(saved.photos, 'early');
    expect(removed).toEqual({ photos: initial, persisted: false });
    expect((await db.loadAlbum()).photos).toEqual(initial);
    expect(await db.deletePhoto(initial, 'missing')).toEqual(removed);
    let album = removed.photos;
    for (let i = 1; i < ALBUM_MAX_PHOTOS; i++) {
      const result = await db.savePhoto(album, meta(`photo-${i}`, 20), blob);
      if (!result.ok) throw new Error('Expected available album capacity');
      album = result.photos;
    }
    expect(album.map((p) => p.meta.id)).toEqual([
      'late',
      ...Array.from({ length: ALBUM_MAX_PHOTOS - 1 }, (_, i) => `photo-${i + 1}`),
    ]);
    expect(await db.savePhoto(album, meta('extra'), blob)).toEqual({ ok: false, reason: 'full' });
    expect(await db.savePhoto(album, meta('late'), blob)).toEqual({
      ok: false,
      reason: 'duplicate',
    });
    expect((await db.loadAlbum()).photos).toHaveLength(ALBUM_MAX_PHOTOS);
  });

  it.each(['error', 'blocked', 'throw', 'hang'])('falls back when open %s', async (mode) => {
    vi.useFakeTimers();
    vi.stubGlobal('indexedDB', {
      open: () => {
        if (mode === 'throw') throw new Error('Denied');
        const request = { onerror: () => {}, onblocked: () => {} };
        if (mode !== 'hang')
          Promise.resolve().then(() =>
            mode === 'error' ? request.onerror() : request.onblocked(),
          );
        return request;
      },
    });
    const db = await import('./album-db');
    const pending = db.loadAlbum();
    await vi.advanceTimersByTimeAsync(3000);
    expect(await pending).toEqual({ photos: [], persisted: false });
    const saved = await db.savePhoto([], meta('fallback'), blob);
    expect(saved).toEqual({
      ok: true,
      photos: [{ meta: meta('fallback'), blob }],
      persisted: false,
    });
  });

  it('skips malformed metadata and blobs, persists valid writes and deletes', async () => {
    const fake = fakeDatabase([
      null,
      {},
      { meta: meta('bad-size'), blob: 'not a blob' },
      { meta: { ...meta('broken'), width: 0 }, blob },
      { id: 'late', meta: meta('late', 20), blob },
      { id: 'early', meta: meta('early', 10), blob },
    ]);
    const db = await import('./album-db');
    const loaded = await db.loadAlbum();
    expect(loaded.persisted).toBe(true);
    expect(loaded.photos.map((p) => p.meta.id)).toEqual(['early', 'late']);
    const saved = await db.savePhoto(loaded.photos, meta('new', 15), blob);
    if (!saved.ok) throw new Error('Expected persisted save');
    expect(saved.persisted).toBe(true);
    expect(fake.values).toContainEqual({ id: 'new', meta: meta('new', 15), blob });
    const removed = await db.deletePhoto(saved.photos, 'early');
    expect(removed.persisted).toBe(true);
    expect((await db.loadAlbum()).photos.map((p) => p.meta.id)).toEqual(['new', 'late']);
    expect(fake.close).toHaveBeenCalledTimes(4);
  });

  it.each(['transaction', 'request', 'hang'] as const)(
    'preserves the memory copy on %s failure',
    async (failure) => {
      vi.useFakeTimers();
      fakeDatabase([], failure);
      const db = await import('./album-db');
      const pending = db.savePhoto([], meta('kept'), blob);
      await vi.advanceTimersByTimeAsync(3000);
      expect(await pending).toEqual({
        ok: true,
        photos: [{ meta: meta('kept'), blob }],
        persisted: false,
      });
      expect(await db.loadAlbum()).toEqual({
        photos: [{ meta: meta('kept'), blob }],
        persisted: false,
      });
      expect(await db.deletePhoto((await db.loadAlbum()).photos, 'kept')).toEqual({
        photos: [],
        persisted: false,
      });
    },
  );
});

// This fake fails deletes before applying changes, matching an aborted transaction.
function retryableDatabase(records: { id: string; meta: PhotoMeta; blob: Blob }[]) {
  const values = [...records];
  let failure: 'request' | 'hang' | undefined;
  vi.stubGlobal('indexedDB', {
    open: () => {
      const request = {
        result: {
          close: () => {},
          transaction: () => {
            let deleting = false;
            const transaction = {
              oncomplete: () => {},
              onerror: () => {},
              onabort: () => {},
              abort: () => transaction.onabort(),
              objectStore: () => ({
                getAll: () => ({ result: [...values] }),
                delete: (id: string) => {
                  deleting = true;
                  if (!failure) {
                    const index = values.findIndex((record) => record.id === id);
                    if (index >= 0) values.splice(index, 1);
                  }
                  return { result: undefined };
                },
              }),
            };
            queueMicrotask(() => {
              if (deleting && failure === 'hang') return;
              if (deleting && failure === 'request') transaction.onerror();
              else transaction.oncomplete();
            });
            return transaction;
          },
        },
        onsuccess: () => {},
      };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  });
  return {
    fail: (mode?: 'request' | 'hang') => {
      failure = mode;
    },
    values,
  };
}

describe('album database consistency', () => {
  it.each(['request', 'hang'] as const)(
    'reports delete %s failure and permits retry',
    async (failure) => {
      vi.useFakeTimers();
      const record = { id: 'kept', meta: meta('kept'), blob };
      const fake = retryableDatabase([record]);
      const db = await import('./album-db');
      const loaded = await db.loadAlbum();
      fake.fail(failure);
      const rejected = expect(db.deletePhoto(loaded.photos, 'kept')).rejects.toThrow(
        db.AlbumDeleteError,
      );
      await vi.advanceTimersByTimeAsync(3000);
      await rejected;
      expect(await db.loadAlbum()).toEqual({
        photos: [{ meta: record.meta, blob }],
        persisted: true,
      });
      fake.fail();
      expect(await db.deletePhoto(loaded.photos, 'kept')).toEqual({ photos: [], persisted: true });
      expect(fake.values).toEqual([]);
    },
  );

  it('checks database capacity against a stale snapshot', async () => {
    const records = Array.from({ length: 60 }, (_, i) => ({
      id: `p${i}`,
      meta: meta(`p${i}`, i),
      blob,
    }));
    const fake = fakeDatabase(records);
    const db = await import('./album-db');
    expect(await db.savePhoto(records.slice(0, 59), meta('extra'), blob)).toEqual({
      ok: false,
      reason: 'full',
    });
    expect(fake.values).toEqual(records);
  });

  it('rejects an id already in the database but absent from the snapshot', async () => {
    const record = { id: 'x', meta: meta('x'), blob };
    const fake = fakeDatabase([record]);
    const db = await import('./album-db');
    expect(await db.savePhoto([], meta('x'), blob)).toEqual({ ok: false, reason: 'duplicate' });
    expect(fake.values).toEqual([record]);
  });

  it('loads the oldest 60 records in deterministic order before limiting', async () => {
    const records = Array.from({ length: 61 }, (_, i) => ({
      id: `p${i}`,
      meta: meta(`p${i}`, i),
      blob,
    }));
    fakeDatabase([
      ...records.filter((_, i) => i % 2 === 0).reverse(),
      ...records.filter((_, i) => i % 2 === 1).reverse(),
    ]);
    const db = await import('./album-db');
    expect((await db.loadAlbum()).photos.map((photo) => photo.meta.id)).toEqual(
      Array.from({ length: 60 }, (_, i) => `p${i}`),
    );
  });

  it('serializes persistence with the shared navigator lock', async () => {
    fakeDatabase();
    const request = vi.fn(async (_name: string, run: () => Promise<unknown>) => run());
    vi.stubGlobal('navigator', { locks: { request } });
    const db = await import('./album-db');
    expect(await db.savePhoto([], meta('locked'), blob)).toEqual({
      ok: true,
      photos: [{ meta: meta('locked'), blob }],
      persisted: true,
    });
    expect(request).toHaveBeenCalledWith('phuot-chibi-album', expect.any(Function));
  });
});
