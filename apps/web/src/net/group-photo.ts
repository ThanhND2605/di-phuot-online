import {
  GroupPhotoSchema,
  PoseSignalSchema,
  groupPhotoJoin,
  countdownSeconds,
  GROUP_PHOTO_COOLDOWN_MS,
  POSE_REPEAT_MS,
} from '@phuot/shared';
import type { SignalRoomStore } from './chat-store';
import type { FriendRide } from './group-ride-sync';

export interface PhotoSession {
  photo: { poseId: string } | undefined;
  enterPhoto(): void;
  isBusy(): boolean;
  selfDistM(): number;
}
export interface GroupPhotoState {
  countdown: { id: string; startedAtMs: number } | undefined;
  notice: 'tooFar' | 'busy' | undefined;
  cooldownUntilMs: number;
}
export interface GroupPhoto {
  getState(): GroupPhotoState;
  start(): Promise<boolean>;
  tick(): 'capture' | undefined;
  poses(): Map<string, string>;
  dispose(): void;
}

export function createGroupPhoto(
  roomStore: SignalRoomStore,
  session: PhotoSession,
  deps: { now(): number; randomUUID(): string; syncFriends(): FriendRide[] },
): GroupPhoto {
  let state: GroupPhotoState = {
    countdown: undefined,
    notice: undefined,
    cooldownUntilMs: 0,
  };
  const poses = new Map<string, string>();
  let disposed = false;
  let generation = 0;
  let pending = false;
  let lastPhotoId: string | undefined;
  let lastPose: string | null = null;
  let lastPoseAt = -Infinity;
  let noticeAt = 0;
  const offSignal = roomStore.getState().onSignal((kind, data) => {
    if (disposed) return;
    const room = roomStore.getState();
    if (room.status !== 'started' || !room.room || !room.userId) return;
    if (kind === 'pose') {
      const parsed = PoseSignalSchema.safeParse(data);
      if (!parsed.success || !room.members.some(({ userId }) => userId === parsed.data.userId))
        return;
      const { userId, poseId } = parsed.data;
      if (poseId === null) poses.delete(userId);
      else poses.set(userId, poseId);
    }
    if (kind !== 'photo') return;
    const parsed = GroupPhotoSchema.safeParse(data);
    if (
      !parsed.success ||
      state.countdown ||
      parsed.data.id === lastPhotoId ||
      !room.members.some(({ userId }) => userId === parsed.data.userId)
    )
      return;
    const result = groupPhotoJoin({
      selfUserId: room.userId,
      hostId: room.room.hostId,
      senderId: parsed.data.userId,
      selfDistM: session.selfDistM(),
      hostDistM: deps.syncFriends().find(({ userId }) => userId === room.room?.hostId)?.motion
        .distM,
      busy: session.isBusy(),
    });
    if (result === 'notHost') return;
    const now = deps.now();
    if (result === 'join') {
      lastPhotoId = parsed.data.id;
      state = { ...state, countdown: { id: parsed.data.id, startedAtMs: now }, notice: undefined };
      if (!session.photo) session.enterPhoto();
    } else {
      noticeAt = now;
      if (state.notice !== result) state = { ...state, notice: result };
    }
  });
  const offRoom = roomStore.subscribe((room, previous) => {
    if (disposed) return;
    if (
      room.status === 'idle' ||
      room.room?.code !== previous.room?.code ||
      room.userId !== previous.userId
    ) {
      generation++;
      pending = false;
      lastPhotoId = undefined;
      lastPose = null;
      lastPoseAt = -Infinity;
      poses.clear();
      if (state.countdown || state.notice || state.cooldownUntilMs) {
        state = { countdown: undefined, notice: undefined, cooldownUntilMs: 0 };
      }
    }
    for (const userId of poses.keys()) {
      if (!room.members.some((member) => member.userId === userId)) poses.delete(userId);
    }
  });
  return {
    getState: () => state,
    poses: () => poses,
    start: async () => {
      const room = roomStore.getState();
      const now = deps.now();
      if (
        disposed ||
        pending ||
        room.status !== 'started' ||
        !room.userId ||
        room.userId !== room.room?.hostId ||
        state.countdown ||
        now < state.cooldownUntilMs
      ) {
        return false;
      }
      const token = generation;
      // Reserve only the in-flight slot; a failed send must leave cooldown untouched.
      pending = true;
      try {
        const sent = await room.sendSignal('photo', { id: deps.randomUUID(), userId: room.userId });
        if (disposed || token !== generation || !sent) return false;
        state = { ...state, cooldownUntilMs: now + GROUP_PHOTO_COOLDOWN_MS };
        return true;
      } catch {
        return false;
      } finally {
        if (token === generation) pending = false;
      }
    },
    tick: () => {
      if (disposed) return;
      const now = deps.now();
      if (state.notice && now - noticeAt >= 4000) state = { ...state, notice: undefined };
      const room = roomStore.getState();
      if (room.status !== 'started' || !room.userId) return;
      const poseId = session.photo?.poseId ?? null;
      if (poseId !== lastPose || (poseId !== null && now - lastPoseAt >= POSE_REPEAT_MS)) {
        // Commit before sending because a tick can run again before the promise settles.
        lastPose = poseId;
        lastPoseAt = now;
        void room.sendSignal('pose', { userId: room.userId, poseId }).catch(() => {});
      }
      if (state.countdown && countdownSeconds(state.countdown.startedAtMs, now) === 0) {
        state = { ...state, countdown: undefined };
        return 'capture';
      }
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      generation++;
      offSignal();
      offRoom();
      poses.clear();
    },
  };
}
