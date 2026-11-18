import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { addPhoto, removePhoto, PhotoMetaSchema, ALBUM_MAX_PHOTOS } from './album.ts';
import type { PhotoMeta } from './album.ts';

function photo(patch: Partial<PhotoMeta> = {}): PhotoMeta {
  return {
    id: 'photo-1',
    tripId: 'trip-1',
    createdAt: 100,
    clockMin: 420,
    distM: 45000,
    stopId: null,
    poseId: 'ngoi-xe',
    filterId: 'goc',
    frameId: 'khong-khung',
    width: 1920,
    height: 1080,
    ...patch,
  };
}
function frozenAlbum(count: number): readonly PhotoMeta[] {
  return Object.freeze(
    Array.from({ length: count }, (_, index) =>
      Object.freeze(photo({ id: `photo-${index}`, createdAt: index })),
    ),
  );
}
function added(album: readonly PhotoMeta[], value: PhotoMeta): PhotoMeta[] {
  const result = addPhoto(album, value);
  if (!result.ok) throw new Error(`Expected successful add, got ${result.reason}`);
  return result.album;
}

describe('photo album (photo-design §1.4)', () => {
  it('returns a new sorted array, preserving insertion order at equal timestamps and frozen inputs', () => {
    const late = Object.freeze(photo({ id: 'late', createdAt: 300 }));
    const equal = Object.freeze(photo({ id: 'equal', createdAt: 100 }));
    const early = Object.freeze(photo({ id: 'early', createdAt: 0 }));
    const album = Object.freeze([late, equal, early]);
    const incoming = Object.freeze(photo({ id: 'incoming', createdAt: 100 }));
    const result = added(album, incoming);
    expect(result).not.toBe(album);
    expect(result).toEqual([early, equal, incoming, late]);
    expect(album).toEqual([late, equal, early]);
    expect(incoming).toEqual(photo({ id: 'incoming', createdAt: 100 }));
    const next = photo({ id: 'next', createdAt: 100 });
    expect(added(Object.freeze(result), next)).toEqual([early, equal, incoming, next, late]);
  });
  it('adds to an empty frozen album', () => {
    const album = Object.freeze([]);
    const value = photo();
    const result = added(album, value);
    expect(result).toEqual([value]);
    expect(result).not.toBe(album);
  });
  it('rejects a duplicate id even with different metadata', () => {
    const album = Object.freeze([Object.freeze(photo())]);
    expect(addPhoto(album, photo({ createdAt: 200 }))).toEqual({ ok: false, reason: 'duplicate' });
    expect(album).toEqual([photo()]);
  });
  it('checks duplicate before full for a 60-photo album', () => {
    const album = frozenAlbum(60);
    expect(addPhoto(album, photo({ id: 'photo-0' }))).toEqual({ ok: false, reason: 'duplicate' });
    expect(album).toEqual(frozenAlbum(60));
  });
  it('exports the 60-photo limit and refuses a unique photo at capacity', () => {
    expect(ALBUM_MAX_PHOTOS).toBe(60);
    const album = frozenAlbum(60);
    expect(addPhoto(album, photo({ id: 'new' }))).toEqual({ ok: false, reason: 'full' });
    expect(album).toEqual(frozenAlbum(60));
  });
  it('accepts the sixtieth photo when there are 59', () => {
    const album = frozenAlbum(59);
    const value = photo({ id: 'new', createdAt: 1000 });
    const result = added(album, value);
    expect(result).toEqual([...album, value]);
    expect(result).toHaveLength(60);
    expect(result).not.toBe(album);
    expect(album).toEqual(frozenAlbum(59));
  });
  it.each([
    { width: 0 },
    { width: 8193 },
    { width: 1.5 },
    { height: 0 },
    { height: 8193 },
    { height: 1.5 },
    { createdAt: -1 },
    { createdAt: 0.5 },
    { createdAt: NaN },
    { stopId: undefined },
    { poseId: 'Ngoi Xe' },
    { poseId: 'a--b' },
    { filterId: 'bad slug' },
    { frameId: 'a--b' },
    { id: '' },
    { id: 'x'.repeat(65) },
    { tripId: '' },
    { tripId: 'x'.repeat(65) },
    { clockMin: -1 },
    { distM: -1 },
  ])('throws ZodError for invalid metadata %j through schema and addPhoto', (patch) => {
    const raw = { ...photo(), ...patch };
    expect(() => PhotoMetaSchema.parse(raw)).toThrow(ZodError);
    // Deliberately cross the TS boundary to exercise runtime validation of persisted data.
    expect(() => addPhoto(Object.freeze([]), raw as unknown as PhotoMeta)).toThrow(ZodError);
  });
  it.each([0, 60])(
    'validates metadata before duplicate/full checks with %s existing photos',
    (count) => {
      const album = frozenAlbum(count);
      expect(() => addPhoto(album, photo({ id: 'photo-0', width: 0 }))).toThrow(ZodError);
      expect(() => addPhoto(album, photo({ id: 'unique', width: 0 }))).toThrow(ZodError);
    },
  );
  it.each([1, 8192])(
    'accepts inclusive dimension boundary %s, zero time/distance and nullable stop',
    (size) => {
      const value = photo({
        width: size,
        height: size,
        createdAt: 0,
        clockMin: 0,
        distM: 0,
        stopId: null,
      });
      expect(PhotoMetaSchema.parse(value)).toEqual(value);
      expect(added([], value)).toEqual([value]);
    },
  );
  it('accepts 64-character identifiers and a string stopId', () => {
    const value = photo({
      id: 'x'.repeat(64),
      tripId: 't'.repeat(64),
      stopId: 'cong-troi-quan-ba',
    });
    expect(PhotoMetaSchema.parse(value)).toEqual(value);
    expect(added([], value)).toEqual([value]);
  });
  it('removes only the matching photo, preserving the order and original frozen album', () => {
    const album = frozenAlbum(3);
    const result = removePhoto(album, 'photo-1');
    expect(result).toEqual([
      photo({ id: 'photo-0', createdAt: 0 }),
      photo({ id: 'photo-2', createdAt: 2 }),
    ]);
    expect(result).not.toBe(album);
    expect(album).toEqual(frozenAlbum(3));
  });
  it('returns an equal but distinct copy when the id does not exist', () => {
    const album = frozenAlbum(3);
    const result = removePhoto(album, 'missing');
    expect(result).toEqual(album);
    expect(result).not.toBe(album);
    expect(album).toEqual(frozenAlbum(3));
  });
  it('returns a distinct empty array when removing from an empty album', () => {
    const album = Object.freeze([]);
    const result = removePhoto(album, 'missing');
    expect(result).toEqual([]);
    expect(result).not.toBe(album);
  });
});
