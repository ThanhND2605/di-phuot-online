import { z } from 'zod';
import { PhotoSlugSchema } from './schema.ts';

export const ALBUM_MAX_PHOTOS = 60;

export const PhotoMetaSchema = z
  .object({
    id: z.string().min(1).max(64),
    tripId: z.string().min(1).max(64),
    createdAt: z.number().finite().int().nonnegative(),
    clockMin: z.number().finite().nonnegative(),
    distM: z.number().finite().nonnegative(),
    stopId: z.string().nullable(),
    poseId: PhotoSlugSchema,
    filterId: PhotoSlugSchema,
    frameId: PhotoSlugSchema,
    width: z.number().int().min(1).max(8192),
    height: z.number().int().min(1).max(8192),
  })
  .strict();

export type PhotoMeta = z.infer<typeof PhotoMetaSchema>;

export function addPhoto(
  album: readonly PhotoMeta[],
  photo: PhotoMeta,
): { ok: true; album: PhotoMeta[] } | { ok: false; reason: 'full' | 'duplicate' } {
  const validated = PhotoMetaSchema.parse(photo);
  if (album.some((existing) => existing.id === validated.id)) {
    return { ok: false, reason: 'duplicate' };
  }
  if (album.length >= ALBUM_MAX_PHOTOS) return { ok: false, reason: 'full' };
  return {
    ok: true,
    album: [...album, validated].sort((a, b) => a.createdAt - b.createdAt),
  };
}

export function removePhoto(album: readonly PhotoMeta[], id: string): PhotoMeta[] {
  return album.filter((photo) => photo.id !== id);
}
