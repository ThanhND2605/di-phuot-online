import {
  GroupPhotoSchema,
  PoseSignalSchema,
  groupPhotoJoin,
  groupPhotoStep,
  groupPhotoPoseLocked,
  groupPhotoReadyCount,
  GROUP_PHOTO_COOLDOWN_MS,
  POSE_REPEAT_MS,
} from '@phuot/shared';
import type { GroupPhotoPhase, GroupPhotoEvent } from '@phuot/shared';
import type { SignalRoomStore } from './chat-store';
import type { FriendRide } from './group-ride-sync';

export const POSE_STALE_MS = 3 * POSE_REPEAT_MS;
export const POSE_RETRY_MS = 1000;

export interface PhotoSession {
  photo: { poseId: string } | undefined;
  enterPhoto(): void;
  isBusy(): boolean;
  selfDistM(): number;
}
export interface GroupPhotoState {
  phase: GroupPhotoPhase;
  countdown: { id: string; startedAtMs: number } | undefined;
  ready: boolean;
  readyCount: { ready: number; total: number } | undefined;
  notice: 'tooFar' | 'busy' | undefined;
  cooldownUntilMs: number;
}
export interface GroupPhoto {
  getState(): GroupPhotoState;
  open(): Promise<boolean>;
  shoot(): Promise<boolean>;
  cancel(): Promise<boolean>;
  setReady(ready: boolean): boolean;
  poseLocked(): boolean;
  tick(): 'capture' | undefined;
  poses(): Map<string, string>;
  dispose(): void;
}

export function createGroupPhoto(
  roomStore: SignalRoomStore,
  session: PhotoSession,
  deps: { now(): number; randomUUID(): string; syncFriends(): FriendRide[] },
): GroupPhoto {
  const initialState = (): GroupPhotoState => ({
    phase: { kind: 'idle' },
    countdown: undefined,
    ready: false,
    readyCount: undefined,
    notice: undefined,
    cooldownUntilMs: 0,
  });
  let state = initialState();
  const poses = new Map<string, string>();
  const readyFor = new Map<string, string>();
  const poseReceivedAt = new Map<string, number>();
  // Remember completed/abandoned sessions so delayed broadcasts cannot rejoin them.
  const closed = new Set<string>();
  let disposed = false;
  let generation = 0;
  let pending = false;
  let hadPhoto = Boolean(session.photo);
  let lastPose: string | null = null;
  let lastReadyFor: string | null = null;
  let lastPoseAt = -Infinity;
  let poseSendSeq = 0;
  let poseRetryPending = false;
  let noticeAt = 0;

  const refreshCount = () => {
    const room = roomStore.getState();
    const count =
      state.phase.kind === 'posing' && room.userId === room.room?.hostId && room.room
        ? groupPhotoReadyCount(
            room.members.map(({ userId }) => userId),
            room.room.hostId,
            readyFor,
            state.phase.id,
          )
        : undefined;
    if (count?.ready !== state.readyCount?.ready || count?.total !== state.readyCount?.total)
      state = { ...state, readyCount: count };
  };
  const removePose = (userId: string) => {
    poses.delete(userId);
    readyFor.delete(userId);
    poseReceivedAt.delete(userId);
  };
  const expirePoses = (now: number) => {
    // Silence must clear readiness too when the exit broadcast is lost.
    for (const [userId, receivedAt] of poseReceivedAt) {
      if (now - receivedAt >= POSE_STALE_MS) removePose(userId);
    }
    refreshCount();
  };
  const applyPhase = (phase: GroupPhotoPhase, closePrevious = true) => {
    const previous = state.phase;
    if (previous === phase) return;
    if (
      closePrevious &&
      previous.kind !== 'idle' &&
      (phase.kind === 'idle' || phase.id !== previous.id)
    )
      closed.add(previous.id);
    const sameSession =
      previous.kind !== 'idle' && phase.kind !== 'idle' && previous.id === phase.id;
    state = {
      ...state,
      phase,
      countdown:
        phase.kind === 'countdown' ? { id: phase.id, startedAtMs: phase.startedAtMs } : undefined,
      ready: sameSession ? state.ready : false,
    };
    refreshCount();
  };
  const step = (event: GroupPhotoEvent) => {
    const result = groupPhotoStep(state.phase, event, deps.now());
    // A local posing timeout still allows a late shoot to go through join checks.
    const timedOut =
      event.type === 'tick' && state.phase.kind === 'posing' && result.phase.kind === 'idle';
    applyPhase(result.phase, !timedOut);
    return result.capture;
  };
  const checkPhotoExit = () => {
    // Session has no subscription: observe exits before signals or pending captures.
    if (hadPhoto && !session.photo) applyPhase({ kind: 'idle' });
    hadPhoto = Boolean(session.photo);
  };
  const currentReadyFor = () =>
    state.ready && session.photo && state.phase.kind !== 'idle' ? state.phase.id : null;
  const sendPose = () => {
    const room = roomStore.getState();
    if (disposed || room.status !== 'started' || !room.userId) return;
    const poseId = session.photo?.poseId ?? null;
    const readiness = currentReadyFor();
    // Reserve before sending; the next frame may run before the promise settles.
    lastPose = poseId;
    lastReadyFor = readiness;
    lastPoseAt = deps.now();
    poseRetryPending = false;
    const token = generation;
    const seq = ++poseSendSeq;
    const retry = () => {
      // A late failure cannot revive a superseded pose, readiness, or room.
      if (
        !disposed &&
        token === generation &&
        seq === poseSendSeq &&
        (session.photo?.poseId ?? null) === poseId &&
        currentReadyFor() === readiness
      )
        poseRetryPending = true;
    };
    void room
      .sendSignal('pose', { userId: room.userId, poseId, readyFor: readiness })
      .then((sent) => {
        if (!sent) retry();
      }, retry);
  };
  const offSignal = roomStore.getState().onSignal((kind, data) => {
    if (disposed) return;
    const room = roomStore.getState();
    if (room.status !== 'started' || !room.room || !room.userId) return;
    if (kind === 'pose') {
      const parsed = PoseSignalSchema.safeParse(data);
      if (!parsed.success || !room.members.some(({ userId }) => userId === parsed.data.userId))
        return;
      const { userId, poseId, readyFor: readiness } = parsed.data;
      if (poseId === null) removePose(userId);
      else {
        poses.set(userId, poseId);
        poseReceivedAt.set(userId, deps.now());
        if (readiness === null) readyFor.delete(userId);
        else readyFor.set(userId, readiness);
      }
      refreshCount();
      return;
    }
    if (kind !== 'photo') return;
    checkPhotoExit();
    const parsed = GroupPhotoSchema.safeParse(data);
    if (
      !parsed.success ||
      parsed.data.userId !== room.room.hostId ||
      !room.members.some(({ userId }) => userId === parsed.data.userId) ||
      state.phase.kind === 'countdown'
    )
      return;
    const { id, action, userId } = parsed.data;
    if (closed.has(id)) return;
    const joined = state.phase.kind !== 'idle' && state.phase.id === id;
    if (action === 'cancel') {
      if (joined) step({ type: action, id });
      return;
    }
    if (!joined) {
      const result = groupPhotoJoin({
        selfUserId: room.userId,
        hostId: room.room.hostId,
        senderId: userId,
        selfDistM: session.selfDistM(),
        hostDistM: deps.syncFriends().find((friend) => friend.userId === room.room?.hostId)?.motion
          .distM,
        busy: session.isBusy(),
      });
      if (result === 'notHost') return;
      if (result !== 'join') {
        noticeAt = deps.now();
        state = { ...state, notice: result };
        return;
      }
    }
    step({ type: action, id });
    state = { ...state, notice: undefined };
    if (!session.photo) session.enterPhoto();
    hadPhoto = Boolean(session.photo);
  });
  const offRoom = roomStore.subscribe((room, previous) => {
    if (disposed) return;
    if (
      room.status === 'idle' ||
      room.room?.code !== previous.room?.code ||
      room.userId !== previous.userId ||
      room.room?.hostId !== previous.room?.hostId
    ) {
      generation++;
      pending = false;
      lastPose = null;
      lastReadyFor = null;
      lastPoseAt = -Infinity;
      poseRetryPending = false;
      hadPhoto = Boolean(session.photo);
      closed.clear();
      poses.clear();
      readyFor.clear();
      poseReceivedAt.clear();
      state = initialState();
    }
    for (const userId of poses.keys()) {
      if (!room.members.some((member) => member.userId === userId)) removePose(userId);
    }
    refreshCount();
  });
  const sendAction = async (action: 'open' | 'shoot' | 'cancel'): Promise<boolean> => {
    const room = roomStore.getState();
    const now = deps.now();
    if (
      disposed ||
      pending ||
      room.status !== 'started' ||
      !room.userId ||
      room.userId !== room.room?.hostId ||
      (action === 'open' ? state.phase.kind !== 'idle' : state.phase.kind !== 'posing') ||
      (action !== 'cancel' && now < state.cooldownUntilMs)
    )
      return false;
    const id = state.phase.kind === 'idle' ? deps.randomUUID() : state.phase.id;
    const token = generation;
    pending = true;
    try {
      const sent = await room.sendSignal('photo', { id, userId: room.userId, action });
      if (disposed || token !== generation || !sent) return false;
      if (action === 'shoot') state = { ...state, cooldownUntilMs: now + GROUP_PHOTO_COOLDOWN_MS };
      return true;
    } catch {
      return false;
    } finally {
      if (token === generation) pending = false;
    }
  };
  return {
    getState: () => {
      expirePoses(deps.now());
      return state;
    },
    poses: () => {
      expirePoses(deps.now());
      return poses;
    },
    open: () => sendAction('open'),
    shoot: () => sendAction('shoot'),
    cancel: () => sendAction('cancel'),
    setReady: (ready) => {
      if (disposed || state.phase.kind !== 'posing' || !session.photo) return false;
      if (state.ready !== ready) {
        state = { ...state, ready };
        sendPose();
      }
      return true;
    },
    poseLocked: () => groupPhotoPoseLocked(state.phase, state.ready),
    tick: () => {
      if (disposed) return;
      const now = deps.now();
      expirePoses(now);
      if (state.notice && now - noticeAt >= 4000) state = { ...state, notice: undefined };
      checkPhotoExit();
      const capture = step({ type: 'tick' });
      const room = roomStore.getState();
      if (room.status !== 'started' || !room.userId) return;
      const poseId = session.photo?.poseId ?? null;
      if (
        poseId !== lastPose ||
        currentReadyFor() !== lastReadyFor ||
        (poseId !== null && now - lastPoseAt >= POSE_REPEAT_MS) ||
        (poseRetryPending && now - lastPoseAt >= POSE_RETRY_MS)
      )
        sendPose();
      if (capture) return 'capture';
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      generation++;
      offSignal();
      offRoom();
      poses.clear();
      readyFor.clear();
      poseReceivedAt.clear();
      state = initialState();
    },
  };
}
