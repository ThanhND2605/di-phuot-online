import { create } from 'zustand';
import {
  parseSave,
  saveSeasonId,
  seasonForMonth,
  SIM_CONSTANTS,
  timeOfDay,
  type PrepChoice,
  type SaveGame,
  type SeasonId,
} from '@phuot/shared';
import { loadGroupSave } from '../lib/group-save-storage';
import { SAVE_KEY } from '../lib/save-storage';
import { loadTrips } from '../journal/store';
import type { FinishedTrip } from '@phuot/shared';
import { tripUrl } from '../ride/trip-url';

/** Việc cần thế giới 3D hoặc màn chuẩn bị; phần tải sau nhận và làm khi đã sẵn sàng. */
export type TitleAction = 'go' | 'resume' | 'prepare' | 'lobby';
export type TitleFocus = 'main' | 'invite' | 'passport' | 'newTrip' | 'journal';

export interface TitleState {
  open: boolean;
  seasonId: SeasonId;
  clockMin: number;
  /** Chuyến một mình đang dở, đọc từ máy người chơi. */
  save: SaveGame | null;
  /** Dấu để nhận ra chuyến trên máy, có cả khi bản lưu không đọc được; null là không có chuyến. */
  tripKey: string | null;
  /** Có chuyến nhưng chưa mở lại được; bản lưu vẫn còn nguyên trên máy. */
  resumeUnavailable: boolean;
  /** Mã phòng của chuyến nhóm đang dở. */
  groupCode: string | null;
  action: TitleAction | null;
  passportOpen: boolean;
  journalOpen: boolean;
  archivedTrips: FinishedTrip[];
  /** Phần của màn chuẩn bị mà màn mở đầu vừa mở. */
  entry: 'steps' | 'lobby';
  focus: TitleFocus;
  // Các mục dưới do phần tải sau báo về.
  attached: boolean;
  worldReady: boolean;
  failed: boolean;
  friends: boolean | undefined;
  plan: Pick<PrepChoice, 'difficultyId' | 'bikeId'> | null;
}

function rawSave(): string | null {
  try {
    return window.localStorage.getItem(SAVE_KEY);
  } catch {
    // Trình duyệt có thể cấm cả việc đọc; khi đó cũng không có gì để ghi đè.
    return null;
  }
}

/** Nguyên văn bản lưu mà phiên chơi đã từ chối; đọc lại vẫn phải biết là chưa mở được. */
let refused: string | null = null;

function savedTrips(): Pick<
  TitleState,
  'save' | 'tripKey' | 'resumeUnavailable' | 'groupCode' | 'archivedTrips'
> {
  const url = tripUrl(query());
  const raw = url.persistent ? rawSave() : null;
  const solo = parseSave(raw);
  const none = solo.ok ? solo.save.stats.finished : solo.reason === 'empty';
  const save = solo.ok && !none ? solo.save : null;
  const group = url.groupPersistent ? loadGroupSave() : null;
  return {
    archivedTrips: loadTrips(),
    save,
    tripKey: none ? null : (save?.tripId ?? raw),
    resumeUnavailable: !none && (!save || raw === refused),
    groupCode: group?.ok && !group.groupSave.save.stats.finished ? group.groupSave.roomCode : null,
  };
}

function query() {
  return new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
}

export const useTitleStore = create<TitleState>(() => ({
  open: typeof window !== 'undefined' && tripUrl(query()).title,
  seasonId: seasonForMonth(new Date().getMonth() + 1),
  clockMin: SIM_CONSTANTS.startClockMin,
  ...savedTrips(),
  action: null,
  passportOpen: false,
  journalOpen: false,
  entry: 'steps',
  focus: 'main',
  attached: false,
  worldReady: false,
  failed: false,
  friends: undefined,
  plan: null,
}));

/** Quay lại màn mở đầu; bản lưu có thể đã đổi trong lúc ở màn khác. */
export function showTitle(focus: TitleFocus) {
  useTitleStore.setState({
    open: true,
    action: null,
    passportOpen: false,
    journalOpen: false,
    entry: 'steps',
    focus,
    ...savedTrips(),
  });
}

/** Đọc lại bản lưu, vì tab khác có thể vừa ghi; việc đang chờ mà không còn hợp thì bỏ. */
export function refreshTrips() {
  const { action } = useTitleStore.getState();
  const trips = savedTrips();
  const stale =
    (action === 'go' && trips.tripKey !== null) ||
    (action === 'resume' && (!trips.save || trips.resumeUnavailable));
  useTitleStore.setState(stale ? { ...trips, action: null, focus: 'main' } : trips);
  if (useTitleStore.getState().journalOpen && !trips.archivedTrips.length)
    useTitleStore.setState({ journalOpen: false, focus: 'journal' });
}

/** Phiên chơi không nhận bản lưu đang có trên máy. */
export function refuseTrip() {
  refused = rawSave();
  refreshTrips();
}

/** Mùa và giờ mà cảnh phải vẽ: của chuyến đang dở nếu có, nếu không thì của người chơi chọn. */
export function titleScene({ save, seasonId, clockMin }: TitleState): {
  seasonId: SeasonId;
  clockMin: number;
} {
  if (!save) return { seasonId, clockMin };
  const { hour, minute } = timeOfDay(save.sim.clockMin);
  return {
    seasonId: saveSeasonId(save, new Date().getMonth() + 1),
    clockMin: hour * 60 + minute,
  };
}
