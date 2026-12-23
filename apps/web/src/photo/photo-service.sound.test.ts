import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Camera, Scene, type WebGLRenderer } from 'three';
import { defaultMotorbike, difficulties, economy, haGiangPois, haGiangRoute } from '@phuot/content';
import type { SoundEffect } from '@phuot/shared';
import { SimSession } from '../ride/sim-session';
import { useGameStore } from '../state/game-store';
import {
  registerPhotoRenderer,
  requestGroupCapture,
  takeGroupCapture,
  takePhoto,
  usePhotoStore,
} from './photo-service';
import { renderPhoto, downloadBlob } from './capture';
import { savePhoto } from '../lib/album-db';

vi.mock('./capture', () => ({ renderPhoto: vi.fn(), downloadBlob: vi.fn() }));
vi.mock('../lib/album-db', () => ({
  loadAlbum: vi.fn(async () => ({ photos: [], persisted: true })),
  savePhoto: vi.fn(),
  deletePhoto: vi.fn(),
  AlbumDeleteError: class extends Error {},
}));
const rendered = { blob: new Blob(['photo']), width: 640, height: 480 };
let unregister: (() => void) | undefined;
function setup() {
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams('seed=1&weather=clear'),
    { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 },
    { economy, haGiangPois },
    haGiangRoute,
    { write: () => true },
  );
  session.enterPhoto();
  const sound = vi.fn<(effect: SoundEffect) => void>();
  session.onSound = sound;
  unregister = registerPhotoRenderer(() => ({
    gl: {} as WebGLRenderer,
    camera: new Camera(),
    scene: new Scene(),
  }));
  return { session, sound };
}
const take = () => takePhoto(() => ({ title: 'Road', subtitle: '' }), 'Test');
beforeEach(() => {
  usePhotoStore.setState(usePhotoStore.getInitialState(), true);
  vi.mocked(renderPhoto).mockReset();
  vi.mocked(renderPhoto).mockResolvedValue(rendered);
  vi.mocked(savePhoto).mockReset();
  vi.mocked(savePhoto).mockResolvedValue({ ok: true, photos: [], persisted: true });
  vi.mocked(downloadBlob).mockReset();
});
afterEach(() => {
  unregister?.();
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
});

it.each(['manual', 'group'] as const)(
  'emits exactly once after successful %s capture, before saving the album',
  async (kind) => {
    const { sound } = setup();
    let finish: ((value: typeof rendered) => void) | undefined;
    vi.mocked(renderPhoto).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    if (kind === 'group') {
      requestGroupCapture();
      requestGroupCapture();
      expect(takeGroupCapture()).toBe(true);
      expect(takeGroupCapture()).toBe(false);
    }
    const pending = take();
    const duplicate = take();
    expect(sound).not.toHaveBeenCalled();
    expect(renderPhoto).toHaveBeenCalledOnce();
    vi.mocked(savePhoto).mockImplementation(async () => {
      expect(sound.mock.calls).toEqual([['photo']]);
      return { ok: false, reason: 'full' };
    });
    if (!finish) throw new Error('Capture did not start');
    finish(rendered);
    await pending;
    await duplicate;
    expect(sound.mock.calls).toEqual([['photo']]);
    expect(usePhotoStore.getState().error).toBe('full');
  },
);

it('does not sound when capture fails or when outside photo mode; a successful retry sounds once', async () => {
  const { session, sound } = setup();
  vi.mocked(renderPhoto).mockRejectedValueOnce(new Error('Canvas failed'));
  await take();
  expect(sound).not.toHaveBeenCalled();
  expect(savePhoto).not.toHaveBeenCalled();
  await take();
  expect(sound.mock.calls).toEqual([['photo']]);
  session.exitPhoto();
  await take();
  expect(sound.mock.calls).toEqual([['photo']]);
});

it('still downloads and saves a rendered photo when the optional sound listener fails', async () => {
  const { sound } = setup();
  sound.mockImplementation(() => {
    throw new Error('No audio');
  });
  await take();
  expect(sound.mock.calls).toEqual([['photo']]);
  expect(downloadBlob).toHaveBeenCalledOnce();
  expect(savePhoto).toHaveBeenCalledOnce();
  expect(usePhotoStore.getState().error).toBeUndefined();
});
