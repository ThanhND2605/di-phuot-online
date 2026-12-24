import { beforeEach, describe, expect, it, vi } from 'vitest';
import { haGiangRoute } from '@phuot/content';
import type { PhotoMeta } from '@phuot/shared';
import { savePhoto } from '../lib/album-db';
import { useGameStore } from '../state/game-store';
import { composePhoto, downloadBlob } from './capture';
import { saveScenePhoto, usePhotoStore } from './photo-service';

vi.mock('./capture', () => ({
  renderPhoto: vi.fn(),
  composePhoto: vi.fn(),
  downloadBlob: vi.fn(),
}));
vi.mock('../lib/album-db', () => ({
  AlbumDeleteError: class extends Error {},
  loadAlbum: vi.fn(async () => ({ photos: [], persisted: true })),
  savePhoto: vi.fn(),
  deletePhoto: vi.fn(),
}));

const blob = new Blob(['boat']);
const shot = {} as HTMLCanvasElement;
const options = { title: 'Thuyền', poseId: 'cheo-thuyen', attribution: '© OSM' };
const stop = haGiangRoute.stops.find((entry) => entry.id === 'ma-pi-leng');
if (!stop) throw new Error('Missing Ma Pi Leng');

beforeEach(() => {
  vi.clearAllMocks();
  usePhotoStore.setState({ album: [], persisted: false, status: 'idle', error: undefined });
  vi.mocked(composePhoto).mockResolvedValue({ blob, width: 1280, height: 800 });
  // Chỉ những gì ảnh cần; phiên chơi đầy đủ đã có test riêng.
  useGameStore.setState({
    session: { route: haGiangRoute, tripId: 'trip-1', seed: 7 },
    sim: { clockMin: 600, startWeekday: 6 },
    km: stop.distM / 1000,
  } as unknown as NonNullable<ReturnType<typeof useGameStore.getState>>);
});

describe('saveScenePhoto', () => {
  it('frames the shot as a postcard and stores where and when it was taken', async () => {
    vi.mocked(savePhoto).mockImplementation(async (album, meta, saved) => ({
      ok: true,
      photos: [...album, { meta, blob: saved }],
      persisted: true,
    }));
    await expect(saveScenePhoto(shot, options)).resolves.toEqual({ blob, album: 'saved' });
    const [source, style] = vi.mocked(composePhoto).mock.calls[0]!;
    expect(source).toBe(shot);
    expect(style.frame.id).toBe('buu-thiep');
    expect(style.lines.title).toBe('Thuyền');
    expect(style.lines.subtitle).toContain('10:00');
    const meta: PhotoMeta | undefined = usePhotoStore.getState().album[0]?.meta;
    expect(meta).toMatchObject({
      tripId: 'trip-1',
      stopId: 'ma-pi-leng',
      poseId: 'cheo-thuyen',
      frameId: 'buu-thiep',
      clockMin: 600,
      width: 1280,
      height: 800,
    });
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('says when the album only lives until the page reloads', async () => {
    vi.mocked(savePhoto).mockResolvedValue({ ok: true, photos: [], persisted: false });
    expect((await saveScenePhoto(shot, options)).album).toBe('temporary');
  });

  it('still hands over the picture when the album is full or broken', async () => {
    vi.mocked(savePhoto).mockResolvedValueOnce({ ok: false, reason: 'full' });
    await expect(saveScenePhoto(shot, options)).resolves.toEqual({ blob, album: 'full' });
    vi.mocked(savePhoto).mockRejectedValueOnce(new Error('disk'));
    await expect(saveScenePhoto(shot, options)).resolves.toEqual({ blob, album: 'failed' });
  });

  it('rejects when the picture cannot be framed', async () => {
    vi.mocked(composePhoto).mockRejectedValueOnce(new Error('no canvas'));
    await expect(saveScenePhoto(shot, options)).rejects.toThrow('no canvas');
    expect(savePhoto).not.toHaveBeenCalled();
  });
});
