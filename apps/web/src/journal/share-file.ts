import type { FinishedTrip } from '@phuot/shared';
import { downloadBlob } from '../photo/capture';

export type FileShare = Partial<Pick<Navigator, 'canShare' | 'share'>>;

export function pictureFilename(trip: Pick<FinishedTrip, 'tripId' | 'finishedAt'>): string {
  const id = trip.tripId.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 16);
  return `phuot-chibi-${id || new Date(trip.finishedAt).toISOString().slice(0, 10)}.png`;
}

export function canSharePicture(file: File, api: FileShare = navigator): boolean {
  try {
    return Boolean(api.share && api.canShare?.({ files: [file] }));
  } catch {
    return false;
  }
}

/** Invoke before yielding: the caller's click still owns transient activation. */
export async function sharePictureFile(
  file: File,
  title: string,
  api: FileShare = navigator,
): Promise<'sent' | 'cancelled' | 'unsupported'> {
  if (!canSharePicture(file, api)) return 'unsupported';
  if (!api.share) return 'unsupported';
  try {
    await api.share({ files: [file], title });
    return 'sent';
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return 'cancelled';
    throw error;
  }
}

export function savePictureFile(file: File): void {
  downloadBlob(file, file.name);
}
