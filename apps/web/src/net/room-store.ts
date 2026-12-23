import { createStore } from 'zustand/vanilla';
import {
  normalizeNickname,
  normalizeRoomCode,
  type CharacterLook,
  type PresenceMember,
  type DifficultyId,
  type SeasonId,
  type LobbyMember,
  type Room,
  type RideSnapshot,
} from '@phuot/shared';
import {
  RoomTransportError,
  type RoomChannel,
  type SignalKind,
  type RoomError,
  type RoomTransport,
} from './room-transport';

export interface RoomSignalActions {
  sendSignal(kind: SignalKind, data: unknown): Promise<boolean>;
  onSignal(listener: (kind: SignalKind, data: unknown) => void): () => void;
}
// Older ride-only consumers can describe their state without implementing signals.
export interface RoomStoreState extends Partial<RoomSignalActions> {
  setKeepsakes?(ids: readonly string[]): Promise<void>;
  setLook?(look: CharacterLook): Promise<void>;
  status: 'idle' | 'busy' | 'lobby' | 'started';
  userId: string | undefined;
  room: Room | undefined;
  members: LobbyMember[];
  hostLeft: boolean;
  error: RoomError | 'invalidNickname' | undefined;
  create(nickname: string, difficultyId: DifficultyId, seasonId?: SeasonId): Promise<void>;
  join(nickname: string, codeInput: string): Promise<void>;
  rejoin(nickname: string, codeInput: string): Promise<void>;
  sendRide(snapshot: RideSnapshot): Promise<boolean>;
  onRide(listener: (payload: unknown) => void): () => void;
  start(): Promise<void>;
  leave(): Promise<void>;
}

const errorCode = (error: unknown): RoomError =>
  error instanceof RoomTransportError ? error.code : 'network';

const sameLook = (left: CharacterLook | undefined, right: CharacterLook) =>
  left !== undefined &&
  (['gender', 'hairId', 'helmetId', 'shirtColor', 'pantsColor', 'helmetColor'] as const).every(
    (key) => left[key] === right[key],
  );

export interface RoomStoreTimers {
  setTimeout(callback: () => void, ms: number): ReturnType<typeof setTimeout>;
  clearTimeout(timer: ReturnType<typeof setTimeout>): void;
  setInterval(callback: () => void, ms: number): ReturnType<typeof setInterval>;
  clearInterval(timer: ReturnType<typeof setInterval>): void;
}

const defaultTimers: RoomStoreTimers = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (timer) => clearTimeout(timer),
  setInterval: (callback, ms) => setInterval(callback, ms),
  clearInterval: (timer) => clearInterval(timer),
};

export function createRoomStore(
  transport: RoomTransport,
  now = Date.now,
  timers: RoomStoreTimers = defaultTimers,
  options?: { getLook?: () => CharacterLook; getKeepsakes?: () => readonly string[] },
) {
  let me: PresenceMember | undefined;
  let channel: RoomChannel | undefined;
  let generation = 0;
  // Motion is frequent and does not belong in reactive UI state.
  const rideListeners = new Set<(payload: unknown) => void>();
  const signalListeners = new Set<(kind: SignalKind, data: unknown) => void>();
  let starting = false;
  let cancelChecks = () => {};
  const idle = () => ({
    status: 'idle' as const,
    userId: undefined,
    room: undefined,
    members: [],
    hostLeft: false,
    error: undefined,
  });

  return createStore<RoomStoreState & RoomSignalActions>((set, get) => {
    type PresenceUpdate = { member: PresenceMember; attempts: number };
    const sameMember = (left: PresenceMember | undefined, right: PresenceMember) =>
      left !== undefined &&
      (left.look === right.look || (right.look !== undefined && sameLook(left.look, right.look))) &&
      (left.keepsakes === right.keepsakes ||
        (left.keepsakes !== undefined &&
          right.keepsakes !== undefined &&
          left.keepsakes.length === right.keepsakes.length &&
          left.keepsakes.every((id, index) => id === right.keepsakes?.[index])));
    let confirmedMember: PresenceMember | undefined;
    let desiredMember: PresenceUpdate | undefined;
    let sendingMember: PresenceUpdate | undefined;
    let presenceRetry: ReturnType<typeof setTimeout> | undefined;
    const cancelPresenceRetry = () => {
      if (presenceRetry !== undefined) timers.clearTimeout(presenceRetry);
      presenceRetry = undefined;
    };
    const resetPresence = () => {
      cancelPresenceRetry();
      confirmedMember = undefined;
      desiredMember = undefined;
      sendingMember = undefined;
    };
    const canSendPresence = () => get().status === 'lobby' || get().status === 'started';
    const sendPresence = async (): Promise<void> => {
      if (sendingMember || !desiredMember || !canSendPresence() || !channel?.updateMe || !me)
        return;
      const update = desiredMember;
      if (sameMember(confirmedMember, update.member)) {
        desiredMember = undefined;
        return;
      }
      const token = generation;
      const currentChannel = channel;
      sendingMember = update;
      update.attempts++;
      let succeeded = false;
      try {
        // Identity stays fixed at join; only confirmed presence changes after success.
        await currentChannel.updateMe!(update.member);
        succeeded = true;
      } catch {
        // Keep failed choices eligible for a bounded retry or an explicit later call.
      }
      if (token !== generation) return;
      sendingMember = undefined;
      if (succeeded) confirmedMember = update.member;
      if (desiredMember !== update) {
        await sendPresence();
      } else if (succeeded) {
        desiredMember = undefined;
      } else {
        const delay = [2000, 5000][update.attempts - 1];
        if (delay !== undefined) {
          presenceRetry = timers.setTimeout(() => {
            presenceRetry = undefined;
            if (token === generation && desiredMember === update) void sendPresence();
          }, delay);
        }
      }
    };
    const queueMember = async (member: PresenceMember) => {
      if (!canSendPresence() || !channel?.updateMe || !me) return;
      // Keep the latest complete choice even after the retry budget is exhausted.
      me = member;
      cancelPresenceRetry();
      if (sendingMember && sameMember(sendingMember.member, member)) {
        desiredMember = sendingMember;
        return;
      }
      if (
        !desiredMember ||
        !sameMember(desiredMember.member, member) ||
        desiredMember.attempts === 3
      ) {
        desiredMember = { member, attempts: 0 };
      }
      await sendPresence();
    };
    const enter = async (
      nicknameInput: string,
      target: DifficultyId | { code: string },
      rejoin = false,
      seasonId?: SeasonId,
    ) => {
      if (get().status !== 'idle') return;
      const nickname = normalizeNickname(nicknameInput);
      set({ error: undefined });
      if (!nickname) {
        set({ error: 'invalidNickname' });
        return;
      }
      const code = typeof target === 'string' ? undefined : normalizeRoomCode(target.code);
      if (code === null) {
        set({ error: 'invalidCode' });
        return;
      }
      const token = ++generation;
      resetPresence();
      set({ status: 'busy' });
      let entered = false;
      let pendingStart = false;
      let verifying = false;
      let retry: ReturnType<typeof setTimeout> | undefined;
      let poll: ReturnType<typeof setInterval> | undefined;
      const active = () => token === generation && get().status === 'lobby';
      const stopChecks = () => {
        if (retry !== undefined) timers.clearTimeout(retry);
        if (poll !== undefined) timers.clearInterval(poll);
        retry = undefined;
        poll = undefined;
      };
      cancelChecks = stopChecks;
      const verifyStart = async (attempt = 0): Promise<void> => {
        if (token !== generation) return;
        if (!entered) {
          pendingStart = true;
          return;
        }
        // Coalesce broadcasts, reconnects and polling into one verification/retry chain.
        if (!active() || starting || verifying || retry !== undefined) return;
        verifying = true;
        try {
          // Broadcasts are untrusted; only the stored room can authorize departure.
          const current = await transport.getRoom(get().room!.code);
          if (!active() || starting) return;
          if (current?.status === 'riding') {
            stopChecks();
            set({ status: 'started', room: current, error: undefined });
          }
        } catch (error) {
          if (!active() || starting) return;
          const code = errorCode(error);
          set({ error: code });
          const delay = [2000, 5000, 10000][attempt];
          if (code === 'network' && delay !== undefined) {
            retry = timers.setTimeout(() => {
              retry = undefined;
              void verifyStart(attempt + 1);
            }, delay);
          }
        } finally {
          verifying = false;
        }
      };
      const startPolling = () => {
        poll = timers.setInterval(() => {
          if (active()) void verifyStart();
        }, 20000);
      };
      try {
        const userId = await transport.signIn();
        const room =
          typeof target === 'string'
            ? await transport.createRoom(target, ...(seasonId === undefined ? [] : [seasonId]))
            : await transport.getRoom(code!);
        if (!room) throw new RoomTransportError('notFound');
        if (rejoin && room.status !== 'riding') throw new RoomTransportError('notStarted');
        if (!rejoin && room.status === 'riding') throw new RoomTransportError('started');
        me = {
          userId,
          nickname,
          joinedAt: now(),
          ...(options?.getLook ? { look: { ...options.getLook() } } : {}),
          ...(options?.getKeepsakes ? { keepsakes: [...options.getKeepsakes()] } : {}),
        };
        channel = await transport.joinChannel(
          room.code,
          me,
          {
            onMembers: (members) => {
              if (token !== generation) return;
              set({ members, hostLeft: !members.some((member) => member.userId === room.hostId) });
            },
            onStart: () => verifyStart(),
            onSignal: (kind, data) => {
              // A queued callback must still belong to the current subscription.
              if (token !== generation) return;
              for (const listener of signalListeners) {
                if (token !== generation) break;
                listener(kind, data);
              }
            },
            onRide: (payload) => {
              // Queued callbacks from a departed or failed subscription cannot reach listeners.
              if (token !== generation) return;
              for (const listener of rideListeners) {
                if (token !== generation) break;
                listener(payload);
              }
            },
          },
          room.hostId,
          ...(rejoin ? [{ rejoin: true }] : []),
        );
        confirmedMember = me;
        set({ status: rejoin ? 'started' : 'lobby', userId, room, error: undefined });
        entered = true;
        // Rejoin already verified a riding room: lobby timers would serve no purpose.
        if (!rejoin) startPolling();
        if (pendingStart) await verifyStart();
      } catch (error) {
        // A failed subscription may still have queued callbacks.
        generation++;
        resetPresence();
        stopChecks();
        set({ ...idle(), error: errorCode(error) });
      }
    };

    return {
      ...idle(),
      setLook: async (look) => {
        if (!me) return;
        await queueMember({ ...me, look: { ...look } });
      },
      setKeepsakes: async (ids) => {
        if (!me || !options?.getKeepsakes) return;
        await queueMember({ ...me, keepsakes: [...ids] });
      },
      create: (nickname, difficultyId, seasonId) => enter(nickname, difficultyId, false, seasonId),
      join: (nickname, code) => enter(nickname, { code }),
      rejoin: (nickname, code) => enter(nickname, { code }, true),
      onSignal: (listener) => {
        signalListeners.add(listener);
        return () => {
          signalListeners.delete(listener);
        };
      },
      sendSignal: async (kind, data) => {
        const { status } = get();
        if ((status !== 'lobby' && status !== 'started') || !channel?.sendSignal) return false;
        const token = generation;
        try {
          await channel.sendSignal(kind, data);
          return token === generation;
        } catch {
          // Callers own failure feedback; transient signals do not change room errors.
          return false;
        }
      },
      onRide: (listener) => {
        rideListeners.add(listener);
        return () => {
          rideListeners.delete(listener);
        };
      },
      sendRide: async (snapshot) => {
        if (get().status !== 'started' || !channel?.sendRide) return false;
        try {
          await channel.sendRide(snapshot);
          return true;
        } catch {
          // Position updates are best effort; the next sample retries without a UI error.
          return false;
        }
      },
      start: async () => {
        const { status, room, userId } = get();
        if (status !== 'lobby' || !room || !channel) return;
        if (userId !== room.hostId) {
          set({ error: 'notHost' });
          return;
        }
        starting = true;
        set({ status: 'busy', error: undefined });
        try {
          const current = await transport.startRoom(room.code);
          await channel.sendStart();
          cancelChecks();
          set({ status: 'started', room: current });
        } catch (error) {
          set({ status: 'lobby', error: errorCode(error) });
        } finally {
          starting = false;
        }
      },
      leave: async () => {
        if (get().status === 'busy') return;
        const previous = channel;
        channel = undefined;
        me = undefined;
        // Invalidate before awaiting teardown, including callbacks from an earlier room.
        generation++;
        resetPresence();
        cancelChecks();
        set({ ...idle(), status: previous ? 'busy' : 'idle' });
        try {
          await previous?.leave();
          set(idle());
        } catch (error) {
          set({ ...idle(), error: errorCode(error) });
        }
      },
    };
  });
}
