import { create } from 'zustand';
import {
  saveSeasonId,
  seasonForMonth,
  SIM_CONSTANTS,
  timeOfDay,
  type PrepChoice,
  type SaveGame,
  type SeasonId,
} from '@phuot/shared';
import { loadGroupSave } from '../lib/group-save-storage';
import { loadSave } from '../lib/save-storage';
import { tripUrl } from '../ride/trip-url';

/** Việc cần thế giới 3D hoặc màn chuẩn bị; phần tải sau nhận và làm khi đã sẵn sàng. */
export type TitleAction = 'go' | 'resume' | 'prepare' | 'lobby';
export type TitleFocus = 'main' | 'invite' | 'passport';

export interface TitleState {
  open: boolean;
  seasonId: SeasonId;
  clockMin: number;
  /** Chuyến một mình đang dở, đọc từ máy người chơi. */
  save: SaveGame | null;
  /** Mã phòng của chuyến nhóm đang dở. */
  groupCode: string | null;
  action: TitleAction | null;
  passportOpen: boolean;
  /** Phần của màn chuẩn bị mà màn mở đầu vừa mở. */
  entry: 'steps' | 'lobby';
  focus: TitleFocus;
  /** Chuyến cũ không mở lại được; bản lưu vẫn còn nguyên trên máy. */
  resumeUnavailable: boolean;
  // Các mục dưới do phần tải sau báo về.
  attached: boolean;
  worldReady: boolean;
  failed: boolean;
  friends: boolean | undefined;
  plan: Pick<PrepChoice, 'difficultyId' | 'bikeId'> | null;
}

function savedTrips(): Pick<TitleState, 'save' | 'groupCode'> {
  const url = tripUrl(query());
  const solo = url.persistent ? loadSave() : null;
  const group = url.groupPersistent ? loadGroupSave() : null;
  return {
    save: solo?.ok && !solo.save.stats.finished ? solo.save : null,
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
  entry: 'steps',
  focus: 'main',
  resumeUnavailable: false,
  attached: false,
  worldReady: false,
  failed: false,
  friends: undefined,
  plan: null,
}));

/** Quay lại màn mở đầu; bản lưu có thể đã đổi trong lúc ở màn khác. */
export function showTitle(focus: TitleFocus) {
  useTitleStore.setState({ open: true, action: null, entry: 'steps', focus, ...savedTrips() });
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
