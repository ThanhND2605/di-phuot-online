import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Camera, Scene, type WebGLRenderer } from 'three';
import { defaultMotorbike, difficulties, economy } from '@phuot/content';
import type { NetRideState, Quest, Route } from '@phuot/shared';
import { SimSession } from '../ride/sim-session';
import { useGameStore } from '../state/game-store';
import { registerPhotoRenderer, takePhoto, usePhotoStore } from './photo-service';
import { renderPhoto, downloadBlob } from './capture';
import { savePhoto } from '../lib/album-db';

vi.mock('./capture', () => ({ renderPhoto: vi.fn(), downloadBlob: vi.fn() }));
vi.mock('../lib/album-db', () => ({
  loadAlbum: vi.fn(async () => ({ photos: [], persisted: true })),
  savePhoto: vi.fn(),
  deletePhoto: vi.fn(),
  AlbumDeleteError: class extends Error {},
}));
const route: Route = {
  schemaVersion: 1,
  id: 'photo-route',
  name: 'Photo',
  attribution: [],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  lengthM: 10_000,
  points: [0, 10_000].map((distM) => ({ distM, x: distM, y: 0, elevM: 0, lat: 0, lon: 0 })),
  stops: [{ id: 'view', name: 'View', kind: 'rest', distM: 0, lat: 0, lon: 0, offsetM: 0 }],
};
const at = { kind: 'stop' as const, segmentId: route.id, id: 'view' };
const q: Quest = {
  id: 'sunset',
  giver: at,
  steps: [
    { id: 'shot', type: 'photo', at, poseId: 'dang-tay', window: { fromMin: 1020, toMin: 1080 } },
  ],
  rewardVnd: 90_000,
  keepsakeIds: [],
};
const rendered = { blob: new Blob(['image'], { type: 'image/png' }), width: 640, height: 480 };
let unregister: (() => void) | undefined;
function setup() {
  const ride: NetRideState = {
    segmentId: route.id,
    distM: 0,
    odometerM: 0,
    dir: 1,
    lateralM: 0,
    leanRad: 0,
    speedMps: 0,
  };
  const s = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams('seed=1&weather=clear'),
    ride,
    { economy, quests: [q], haGiangPois: { ...route, routeId: route.id, pois: [] } },
    route,
    { write: () => true },
  );
  s.questLog = { active: [{ questId: q.id, stepIndex: 0, damaged: false }], doneIds: [] };
  s.state.clockMin = 1079;
  s.enterPhoto();
  s.setPhotoPose('dang-tay');
  // capture is mocked; no actual WebGL context is created.
  const gl = {} as WebGLRenderer;
  unregister = registerPhotoRenderer(() => ({ gl, camera: new Camera(), scene: new Scene() }));
  return { s, ride };
}
const take = () => takePhoto(() => ({ title: 'View', subtitle: 'Sunset' }), 'Test');
beforeEach(() => {
  vi.mocked(renderPhoto).mockReset();
  vi.mocked(renderPhoto).mockResolvedValue(rendered);
  vi.mocked(savePhoto).mockReset();
  vi.mocked(savePhoto).mockImplementation(async (_photos, meta, blob) => ({
    ok: true,
    photos: [{ meta, blob }],
    persisted: true,
  }));
  vi.mocked(downloadBlob).mockClear();
  usePhotoStore.setState({ status: 'idle', album: [], error: undefined });
});
afterEach(() => {
  unregister?.();
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
});
it.each([false, true])(
  'records click place/time after successful render and before album save (full=%s)',
  async (full) => {
    const { s, ride } = setup();
    const money = s.state.moneyVnd;
    let release: ((value: typeof rendered) => void) | undefined;
    vi.mocked(renderPhoto).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const shotSpy = vi.spyOn(s, 'questShot');
    const recordSpy = vi.spyOn(s, 'recordQuestShot');
    vi.mocked(savePhoto).mockImplementation(async (_photos, meta, blob) => {
      expect(s.questLog.doneIds).toEqual([q.id]);
      expect(recordSpy).toHaveBeenCalledTimes(1);
      return full
        ? { ok: false, reason: 'full' }
        : { ok: true, photos: [{ meta, blob }], persisted: true };
    });
    const pending = take();
    expect(shotSpy).toHaveBeenCalledWith('dang-tay');
    expect(renderPhoto).toHaveBeenCalledTimes(1);
    expect(recordSpy).not.toHaveBeenCalled();
    expect(s.questLog.doneIds).toEqual([]);
    // Move out of range and past sunset while render is pending: click data must remain 17:59/view.
    ride.distM = 5000;
    s.state.clockMin = 1081;
    s.setPhotoPose('ngoi-xe');
    if (release === undefined) throw new Error('Render did not start');
    release(rendered);
    await pending;
    expect(recordSpy).toHaveBeenCalledWith({ places: [at], poseId: 'dang-tay', clockMin: 1079 });
    expect(s.questLog.doneIds).toEqual([q.id]);
    expect(s.state.moneyVnd).toBe(money + 90_000);
    expect(savePhoto).toHaveBeenCalledTimes(1);
    const clicked = shotSpy.mock.invocationCallOrder[0];
    const renderedAt = vi.mocked(renderPhoto).mock.invocationCallOrder[0];
    const recorded = recordSpy.mock.invocationCallOrder[0];
    const saved = vi.mocked(savePhoto).mock.invocationCallOrder[0];
    if (
      clicked === undefined ||
      renderedAt === undefined ||
      recorded === undefined ||
      saved === undefined
    )
      throw new Error('Missing capture stages');
    expect(clicked).toBeLessThan(renderedAt);
    expect(renderedAt).toBeLessThan(recorded);
    expect(recorded).toBeLessThan(saved);
    expect(usePhotoStore.getState().error).toBe(full ? 'full' : undefined);
  },
);
it('render failure gives no progress or cash; retry succeeds', async () => {
  const { s } = setup();
  const money = s.state.moneyVnd;
  const recordSpy = vi.spyOn(s, 'recordQuestShot');
  vi.mocked(renderPhoto).mockRejectedValueOnce(new Error('render failed'));
  await take();
  expect(recordSpy).not.toHaveBeenCalled();
  expect(s.questLog.doneIds).toEqual([]);
  expect(s.state.moneyVnd).toBe(money);
  expect(savePhoto).not.toHaveBeenCalled();
  expect(usePhotoStore.getState().error).toBe('capture');
  await take();
  expect(s.questLog.doneIds).toEqual([q.id]);
  expect(s.state.moneyVnd).toBe(money + 90_000);
});
it('capture away from any quest place does not advance; returning gives successful control', async () => {
  const { s, ride } = setup();
  ride.distM = 5000;
  s.setPhotoPose('dang-tay');
  await take();
  expect(s.questLog.doneIds).toEqual([]);
  ride.distM = 0;
  s.setPhotoPose('dang-tay');
  await take();
  expect(s.questLog.doneIds).toEqual([q.id]);
});
