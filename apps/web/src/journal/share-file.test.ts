import { afterEach, expect, it, vi } from 'vitest';
import {
  canSharePicture,
  pictureFilename,
  savePictureFile,
  sharePictureFile,
  type FileShare,
} from './share-file';
import { downloadBlob } from '../photo/capture';
vi.mock('../photo/capture', () => ({ downloadBlob: vi.fn() }));
const file = new File(['png'], 'phuot-chibi-trip.png', { type: 'image/png' });
const api = (): FileShare => ({
  canShare: vi.fn(() => true),
  share: vi.fn().mockResolvedValue(undefined),
});
afterEach(() => vi.clearAllMocks());
it('checks the exact file and invokes native share synchronously with title', async () => {
  const service = api();
  expect(canSharePicture(file, service)).toBe(true);
  expect(service.canShare).toHaveBeenCalledWith({ files: [file] });
  const pending = sharePictureFile(file, 'Phượt Chibi', service);
  expect(service.share).toHaveBeenCalledWith({ files: [file], title: 'Phượt Chibi' });
  await expect(pending).resolves.toBe('sent');
});
it('hides unsupported file sharing, including throwing capability implementations', async () => {
  const service = api();
  service.canShare = () => false;
  expect(canSharePicture(file, service)).toBe(false);
  await expect(sharePictureFile(file, 'Trip', service)).resolves.toBe('unsupported');
  expect(service.share).not.toHaveBeenCalled();
  service.canShare = () => {
    throw new Error('policy');
  };
  expect(canSharePicture(file, service)).toBe(false);
  expect(canSharePicture(file, {} as FileShare)).toBe(false);
});
it('silently returns from user cancellation, and propagates other errors for download fallback', async () => {
  const service = api();
  service.share = vi.fn().mockRejectedValue(new DOMException('Cancelled', 'AbortError'));
  await expect(sharePictureFile(file, 'Trip', service)).resolves.toBe('cancelled');
  service.share = vi.fn().mockRejectedValue(new Error('Failed'));
  await expect(sharePictureFile(file, 'Trip', service)).rejects.toThrow('Failed');
});
it('downloads the prepared file without changing its bytes or name', () => {
  savePictureFile(file);
  expect(downloadBlob).toHaveBeenCalledWith(file, file.name);
});
it('uses only a short safe trip ID or date in filenames', () => {
  expect(pictureFilename({ tripId: '12345678-1234-1234-1234', finishedAt: 0 })).toBe(
    'phuot-chibi-12345678-1234-12.png',
  );
  expect(pictureFilename({ tripId: '', finishedAt: 0 })).toBe('phuot-chibi-1970-01-01.png');
});
