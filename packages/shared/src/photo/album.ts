import { z } from 'zod';
export const ALBUM_MAX_PHOTOS = 60;
export interface PhotoMeta {
  id: string;
  tripId: string;
  createdAt: number;
  clockMin: number;
  distM: number;
  stopId: string | null;
  poseId: string;
  filterId: string;
  frameId: string;
  width: number;
  height: number;
}
export const PhotoMetaSchema = z.custom<PhotoMeta>().transform((): PhotoMeta => {
  throw new Error('not implemented');
});
export function addPhoto(
  album: readonly PhotoMeta[],
  photo: PhotoMeta,
): { ok: true; album: PhotoMeta[] } | { ok: false; reason: 'full' | 'duplicate' } {
  void album;
  void photo;
  throw new Error('not implemented');
}
export function removePhoto(album: readonly PhotoMeta[], id: string): PhotoMeta[] {
  void album;
  void id;
  throw new Error('not implemented');
}
