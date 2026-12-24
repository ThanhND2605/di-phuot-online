import { useKeepsakeStore } from '../state/keepsake-store';
import { photoOptions, keepsakeFrames } from '@phuot/content';
import { photoLabel, type PhotoLabel, type PhotoMeta } from '@phuot/shared';
import { create } from 'zustand';
import {
  AlbumDeleteError,
  deletePhoto,
  loadAlbum,
  savePhoto,
  type AlbumPhoto,
} from '../lib/album-db';
import { useGameStore } from '../state/game-store';
import { photoSubtitle } from './photo-title';
import { composePhoto, downloadBlob, renderPhoto, type PhotoRenderer } from './capture';

interface PhotoState {
  groupCapturePending: boolean;
  filterId: string;
  frameId: string;
  album: AlbumPhoto[];
  persisted: boolean;
  status: 'idle' | 'capturing';
  error?: 'full' | 'duplicate' | 'capture' | 'delete-failed';
}

const defaultFilter = photoOptions.filters.find((filter) => filter.css === 'none');
const defaultFrame = photoOptions.frames.find((frame) => frame.style === 'none');
if (!defaultFilter || !defaultFrame) throw new Error('Missing default photo options');

export const usePhotoStore = create<PhotoState>(() => ({
  groupCapturePending: false,
  filterId: defaultFilter.id,
  frameId: defaultFrame.id,
  album: [],
  persisted: false,
  status: 'idle',
}));

// PhotoPanel supplies localized labels when it handles this capture request.
export function requestGroupCapture(): void {
  if (useGameStore.getState()?.session.photo) usePhotoStore.setState({ groupCapturePending: true });
}

export function takeGroupCapture(): boolean {
  if (!useGameStore.getState()?.session.photo) {
    cancelGroupCapture();
    return false;
  }
  const { status, groupCapturePending } = usePhotoStore.getState();
  // Keep one request while a manual capture is busy, then consume before notifying listeners.
  if (status === 'capturing' || !groupCapturePending) return false;
  cancelGroupCapture();
  return true;
}

export function cancelGroupCapture(): void {
  // Avoid recursive store notifications when a subscriber checks an already cleared request.
  if (usePhotoStore.getState().groupCapturePending)
    usePhotoStore.setState({ groupCapturePending: false });
}

export function setPhotoFilter(id: string): void {
  if (photoOptions.filters.some((filter) => filter.id === id))
    usePhotoStore.setState({ filterId: id });
}

export function availablePhotoFrames(owned: readonly string[]) {
  return [...photoOptions.frames, ...keepsakeFrames.filter((frame) => owned.includes(frame.id))];
}
export function setPhotoFrame(id: string): void {
  if (usePhotoStore.getState().status === 'capturing') return;
  if (availablePhotoFrames(useKeepsakeStore.getState().owned).some((frame) => frame.id === id))
    usePhotoStore.setState({ frameId: id });
}

// Keep the stored selection and UI aligned when ownership is refreshed.
useKeepsakeStore.subscribe(({ owned }) => {
  const { frameId } = usePhotoStore.getState();
  if (!availablePhotoFrames(owned).some((frame) => frame.id === frameId))
    usePhotoStore.setState({ frameId: defaultFrame.id });
});

let renderer: (() => PhotoRenderer) | undefined;
export function registerPhotoRenderer(get: () => PhotoRenderer): () => void {
  renderer = get;
  return () => {
    if (renderer === get) renderer = undefined;
  };
}

let initialization: Promise<void> | undefined;
let albumQueue = Promise.resolve();

function enqueue(action: () => Promise<void>): Promise<void> {
  const pending = albumQueue.then(action);
  albumQueue = pending.catch(() => {});
  return pending;
}

export function initAlbum(): Promise<void> {
  initialization ??= enqueue(async () => {
    const { photos, persisted } = await loadAlbum();
    usePhotoStore.setState({ album: photos, persisted });
  });
  return initialization;
}

export async function deleteFromAlbum(id: string): Promise<{ ok: boolean }> {
  await initAlbum();
  let ok = true;
  await enqueue(async () => {
    try {
      const { photos, persisted } = await deletePhoto(usePhotoStore.getState().album, id);
      usePhotoStore.setState({ album: photos, persisted, error: undefined });
    } catch (error) {
      if (!(error instanceof AlbumDeleteError)) throw error;
      usePhotoStore.setState({ error: 'delete-failed' });
      ok = false;
    }
  });
  return { ok };
}

// Dev URLs never start a saved trip, so their photos group by seed instead.
export function albumTripId(session: { tripId: string; seed: number }): string {
  return session.tripId || `trip-${session.seed}`;
}

let sequence = 0;
function uniqueId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `photo-${Date.now().toString(36)}-${(++sequence).toString(36)}-${Math.random().toString(36).slice(2)}`
  );
}

function timestamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export async function takePhoto(
  format: (label: PhotoLabel) => { title: string; subtitle: string },
  attribution: string,
): Promise<void> {
  const game = useGameStore.getState();
  if (!game?.session.photo || usePhotoStore.getState().status === 'capturing') return;
  const poseId = game.session.photo.poseId;
  const shot = game.session.questShot(poseId);
  usePhotoStore.setState({ status: 'capturing', error: undefined });
  try {
    const capture = async () => {
      try {
        const { filterId, frameId: selectedFrameId } = usePhotoStore.getState();
        const filter = photoOptions.filters.find((item) => item.id === filterId);
        const frame =
          availablePhotoFrames(useKeepsakeStore.getState().owned).find(
            (item) => item.id === selectedFrameId,
          ) ?? defaultFrame;
        if (!renderer || !filter || !frame) throw new Error('Photo renderer unavailable');
        const frameId = frame.id;
        usePhotoStore.setState({ frameId });
        const { session, sim } = game;
        const distM = game.km * 1000;
        const label = photoLabel({
          stops: session.route.stops,
          distM,
          clockMin: sim.clockMin,
          startWeekday: sim.startWeekday,
        });
        const createdAt = Date.now();
        const metaBase = {
          id: uniqueId(),
          tripId: albumTripId(session),
          createdAt,
          clockMin: sim.clockMin,
          distM,
          stopId: label.stopId,
          poseId,
          filterId,
          frameId,
        };
        const { blob, width, height } = await renderPhoto({
          ...renderer(),
          filterCss: filter.css,
          frame,
          lines: format(label),
          attribution,
        });
        return { blob, width, height, metaBase, label, createdAt };
      } catch {
        usePhotoStore.setState({ error: 'capture' });
        return undefined;
      }
    };
    const captured = await capture();
    if (!captured) return;
    try {
      game.session.onSound?.('photo');
    } catch {
      // Optional sound output must not prevent downloading a successful capture.
    }
    if (shot) game.session.recordQuestShot(shot);
    const { blob, width, height, metaBase, label, createdAt } = captured;
    try {
      const meta: PhotoMeta = { ...metaBase, width, height };
      downloadBlob(
        blob,
        `phuot-chibi-${label.stopId ?? `km${label.km}`}-${timestamp(new Date(createdAt))}.png`,
      );
      await initAlbum();
      await enqueue(async () => {
        const result = await savePhoto(usePhotoStore.getState().album, meta, blob);
        if (result.ok)
          usePhotoStore.setState({ album: result.photos, persisted: result.persisted });
        else usePhotoStore.setState({ error: result.reason });
      });
    } catch {
      usePhotoStore.setState({ error: 'capture' });
    }
  } finally {
    usePhotoStore.setState({ status: 'idle' });
  }
}

export interface ScenePhotoResult {
  blob: Blob;
  /** 'temporary': chỉ giữ tới khi tải lại trang; 'full': album đủ 60 ảnh nên không cất được. */
  album: 'saved' | 'temporary' | 'full' | 'failed';
}

/** Ảnh kỷ niệm chụp từ cảnh riêng của một trò, không qua chế độ chụp ảnh. */
export async function saveScenePhoto(
  shot: HTMLCanvasElement,
  options: { title: string; poseId: string; attribution: string },
): Promise<ScenePhotoResult> {
  const game = useGameStore.getState();
  const frame = photoOptions.frames.find((entry) => entry.style === 'postcard');
  if (!game || !frame || !defaultFilter) throw new Error('Scene photo unavailable');
  const { session, sim } = game;
  const distM = game.km * 1000;
  const label = photoLabel({
    stops: session.route.stops,
    distM,
    clockMin: sim.clockMin,
    startWeekday: sim.startWeekday,
  });
  const { blob, width, height } = await composePhoto(shot, {
    filterCss: defaultFilter.css,
    frame,
    lines: { title: options.title, subtitle: photoSubtitle(label) },
    attribution: options.attribution,
  });
  const meta: PhotoMeta = {
    id: uniqueId(),
    tripId: albumTripId(session),
    createdAt: Date.now(),
    clockMin: sim.clockMin,
    distM,
    stopId: label.stopId,
    poseId: options.poseId,
    filterId: defaultFilter.id,
    frameId: frame.id,
    width,
    height,
  };
  let album: ScenePhotoResult['album'] = 'failed';
  try {
    await initAlbum();
    await enqueue(async () => {
      const result = await savePhoto(usePhotoStore.getState().album, meta, blob);
      if (result.ok) {
        usePhotoStore.setState({ album: result.photos, persisted: result.persisted });
        album = result.persisted ? 'saved' : 'temporary';
      } else if (result.reason === 'full') album = 'full';
    });
  } catch {
    // Album hỏng thì người chơi vẫn còn tấm ảnh để tải về.
  }
  return { blob, album };
}
