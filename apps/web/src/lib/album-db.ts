import { addPhoto, PhotoMetaSchema, removePhoto, type PhotoMeta } from '@phuot/shared';

export interface AlbumPhoto {
  meta: PhotoMeta;
  blob: Blob;
}

export class AlbumDeleteError extends Error {
  constructor() {
    super('Album delete failed');
    this.name = 'AlbumDeleteError';
  }
}

let memory: AlbumPhoto[] = [];
let unavailable = false;
const TIMEOUT_MS = 3000;

function closeDatabase(db: IDBDatabase): void {
  try {
    db.close();
  } catch {
    unavailable = true;
  }
}

async function withDatabase<T>(run: (db: IDBDatabase) => Promise<T>): Promise<T | undefined> {
  if (unavailable) return undefined;
  let db: IDBDatabase | undefined;
  try {
    db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('phuot-chibi', 1);
      let settled = false;
      const timer = setTimeout(() => fail(), TIMEOUT_MS);
      const fail = () => {
        settled = true;
        clearTimeout(timer);
        reject(new Error('Album database unavailable'));
      };
      request.onerror = fail;
      request.onblocked = fail;
      request.onupgradeneeded = () => {
        try {
          if (!request.result.objectStoreNames.contains('photos'))
            request.result.createObjectStore('photos', { keyPath: 'id' });
        } catch {
          fail();
        }
      };
      request.onsuccess = () => {
        clearTimeout(timer);
        if (settled) closeDatabase(request.result);
        else {
          settled = true;
          request.result.onversionchange = () => closeDatabase(request.result);
          resolve(request.result);
        }
      };
    });
    return await run(db);
  } catch (error) {
    if (error instanceof AlbumDeleteError) throw error;
    // Stay in memory after failure so a later read cannot resurrect deleted photos.
    unavailable = true;
    return undefined;
  } finally {
    if (db) closeDatabase(db);
  }
}

function transact<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('photos', mode);
    const timer = setTimeout(() => {
      reject(new Error('Album transaction timed out'));
      try {
        transaction.abort();
      } catch {
        // A transaction may finish just before the timeout callback runs.
      }
    }, TIMEOUT_MS);
    const fail = () => {
      clearTimeout(timer);
      reject(new Error('Album transaction failed'));
    };
    transaction.onerror = fail;
    transaction.onabort = fail;
    try {
      const request = action(transaction.objectStore('photos'));
      request.onerror = fail;
      transaction.oncomplete = () => {
        clearTimeout(timer);
        resolve(request.result);
      };
    } catch {
      fail();
    }
  });
}

function validPhotos(records: unknown[]): AlbumPhoto[] {
  const photos: AlbumPhoto[] = [];
  for (const record of records) {
    if (typeof record !== 'object' || record === null || !('meta' in record) || !('blob' in record))
      continue;
    const parsed = PhotoMetaSchema.safeParse(record.meta);
    if (parsed.success && record.blob instanceof Blob)
      photos.push({ meta: parsed.data, blob: record.blob });
  }
  return photos.sort(
    (a, b) =>
      a.meta.createdAt - b.meta.createdAt ||
      (a.meta.id < b.meta.id ? -1 : a.meta.id > b.meta.id ? 1 : 0),
  );
}

export async function loadAlbum(): Promise<{ photos: AlbumPhoto[]; persisted: boolean }> {
  const records = await withDatabase((db) =>
    transact<unknown[]>(db, 'readonly', (s) => s.getAll()),
  );
  if (records === undefined) return { photos: [...memory], persisted: false };
  const photos: AlbumPhoto[] = [];
  for (const photo of validPhotos(records)) {
    const result = addPhoto(
      photos.map((p) => p.meta),
      photo.meta,
    );
    if (result.ok) photos.push(photo);
  }
  memory = photos;
  return { photos: [...memory], persisted: true };
}

export async function savePhoto(
  album: readonly AlbumPhoto[],
  meta: PhotoMeta,
  blob: Blob,
): Promise<
  | { ok: true; photos: AlbumPhoto[]; persisted: boolean }
  | { ok: false; reason: 'full' | 'duplicate' }
> {
  const result = addPhoto(
    album.map((p) => p.meta),
    meta,
  );
  if (!result.ok) return result;
  const entries = new Map(album.map((p) => [p.meta.id, p]));
  entries.set(meta.id, { meta, blob });
  const photos = result.album.map((entry) => ({ meta: entry, blob: entries.get(entry.id)!.blob }));
  const persist = () =>
    withDatabase(async (db) => {
      const records = await transact<unknown[]>(db, 'readonly', (s) => s.getAll());
      const current = addPhoto(
        validPhotos(records).map((p) => p.meta),
        meta,
      );
      if (!current.ok) return current;
      await transact(db, 'readwrite', (s) => s.put({ id: meta.id, meta, blob }));
      return { ok: true } as const;
    });
  const saved =
    typeof navigator !== 'undefined' && navigator.locks
      ? await navigator.locks.request('phuot-chibi-album', persist)
      : await persist();
  if (saved && !saved.ok) return saved;
  memory = photos;
  return { ok: true, photos: [...photos], persisted: saved?.ok === true };
}

export async function deletePhoto(album: readonly AlbumPhoto[], id: string) {
  const remaining = new Set(
    removePhoto(
      album.map((p) => p.meta),
      id,
    ).map((p) => p.id),
  );
  const deleted = await withDatabase(async (db) => {
    try {
      await transact(db, 'readwrite', (s) => s.delete(id));
    } catch {
      // Keep the database available so a transient failure can be retried.
      throw new AlbumDeleteError();
    }
    return true;
  });
  memory = album.filter((p) => remaining.has(p.meta.id));
  return { photos: [...memory], persisted: deleted === true };
}
