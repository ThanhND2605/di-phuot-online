import { afterEach, expect, it, vi } from 'vitest';
import { Camera, Scene, type WebGLRenderer } from 'three';
import { keepsakeFrames } from '@phuot/content';
import { useKeepsakeStore } from '../state/keepsake-store';
import { useGameStore, type GameSnapshot } from '../state/game-store';
import {
  availablePhotoFrames,
  setPhotoFrame,
  takePhoto,
  registerPhotoRenderer,
  usePhotoStore,
} from './photo-service';
import { renderPhoto } from './capture';
import { savePhoto } from '../lib/album-db';
vi.mock('./capture', () => ({ renderPhoto: vi.fn(), downloadBlob: vi.fn() }));
vi.mock('../lib/album-db', () => ({
  loadAlbum: async () => ({ photos: [], persisted: true }),
  savePhoto: vi.fn(async () => ({ ok: true, photos: [], persisted: true })),
}));
afterEach(() => {
  usePhotoStore.setState(usePhotoStore.getInitialState(), true);
  useKeepsakeStore.setState({ owned: [], worn: [] });
  useGameStore.setState(null, true);
  vi.clearAllMocks();
});
it('ignores locked selections and resets a selection when ownership disappears', () => {
  expect(availablePhotoFrames([]).some((frame) => frame.id === 'khung-anh-cu')).toBe(false);
  setPhotoFrame('khung-anh-cu');
  expect(usePhotoStore.getState().frameId).toBe('khong-khung');
  useKeepsakeStore.setState({ owned: ['khung-anh-cu'] });
  setPhotoFrame('khung-anh-cu');
  expect(usePhotoStore.getState().frameId).toBe('khung-anh-cu');
  useKeepsakeStore.setState({ owned: [] });
  expect(usePhotoStore.getState().frameId).toBe('khong-khung');
});
it.each([...keepsakeFrames.map((frame) => frame.id), 'khong-khung'])(
  'captures and saves the same frozen frame: %s',
  async (id) => {
    useKeepsakeStore.setState({ owned: keepsakeFrames.map((frame) => frame.id) });
    setPhotoFrame(id);
    useGameStore.setState(
      {
        session: {
          photo: { poseId: 'ngoi-xe' },
          questShot: () => undefined,
          route: { stops: [] },
          tripId: 'trip',
          seed: 1,
        },
        sim: { clockMin: 900, startWeekday: 1 },
        km: 0,
      } as unknown as GameSnapshot,
      true,
    );
    const unregister = registerPhotoRenderer(() => ({
      gl: {} as WebGLRenderer,
      camera: new Camera(),
      scene: new Scene(),
    }));
    vi.mocked(renderPhoto).mockImplementation(async () => {
      setPhotoFrame('polaroid');
      expect(usePhotoStore.getState().frameId).toBe(id);
      return { blob: new Blob(['photo']), width: 640, height: 480 };
    });
    try {
      await takePhoto(() => ({ title: 'Road', subtitle: '' }), 'Attribution');
      expect(renderPhoto).toHaveBeenCalledWith(
        expect.objectContaining({ frame: expect.objectContaining({ id }) }),
      );
      expect(savePhoto).toHaveBeenCalledWith(
        expect.any(Array),
        expect.objectContaining({ frameId: id }),
        expect.any(Blob),
      );
      expect(usePhotoStore.getState().error).toBeUndefined();
    } finally {
      unregister();
    }
  },
);
