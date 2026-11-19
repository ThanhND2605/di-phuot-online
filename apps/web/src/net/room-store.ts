import { createStore } from 'zustand/vanilla';
import {
  normalizeNickname,
  normalizeRoomCode,
  type DifficultyId,
  type LobbyMember,
  type Room,
} from '@phuot/shared';
import {
  RoomTransportError,
  type RoomChannel,
  type RoomError,
  type RoomTransport,
} from './room-transport';

export interface RoomStoreState {
  status: 'idle' | 'busy' | 'lobby' | 'started';
  userId: string | undefined;
  room: Room | undefined;
  members: LobbyMember[];
  hostLeft: boolean;
  error: RoomError | 'invalidNickname' | undefined;
  create(nickname: string, difficultyId: DifficultyId): Promise<void>;
  join(nickname: string, codeInput: string): Promise<void>;
  start(): Promise<void>;
  leave(): Promise<void>;
}

const errorCode = (error: unknown): RoomError =>
  error instanceof RoomTransportError ? error.code : 'network';

export function createRoomStore(transport: RoomTransport, now = Date.now) {
  let channel: RoomChannel | undefined;
  let generation = 0;
  let starting = false;
  const idle = () => ({
    status: 'idle' as const,
    userId: undefined,
    room: undefined,
    members: [],
    hostLeft: false,
    error: undefined,
  });

  return createStore<RoomStoreState>((set, get) => {
    const enter = async (nicknameInput: string, target: DifficultyId | { code: string }) => {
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
      set({ status: 'busy' });
      try {
        const userId = await transport.signIn();
        const room =
          typeof target === 'string'
            ? await transport.createRoom(target)
            : await transport.getRoom(code!);
        if (!room) throw new RoomTransportError('notFound');
        if (room.status === 'riding') throw new RoomTransportError('started');
        channel = await transport.joinChannel(
          room.code,
          { userId, nickname, joinedAt: now() },
          {
            onMembers: (members) => {
              if (token !== generation) return;
              set({ members, hostLeft: !members.some((member) => member.userId === room.hostId) });
            },
            onStart: async () => {
              if (token !== generation) return;
              // The local start owns its result even if verification finishes after a send failure.
              const localStart = starting;
              try {
                // Broadcasts are untrusted; only the stored room can authorize departure.
                const current = await transport.getRoom(room.code);
                if (token !== generation || localStart || starting) return;
                if (current?.status === 'riding')
                  set({ status: 'started', room: current, error: undefined });
              } catch (error) {
                if (token === generation && !localStart && !starting)
                  set({ error: errorCode(error) });
              }
            },
          },
          room.hostId,
        );
        set({ status: 'lobby', userId, room, error: undefined });
      } catch (error) {
        // A failed subscription may still have queued callbacks.
        generation++;
        set({ ...idle(), error: errorCode(error) });
      }
    };

    return {
      ...idle(),
      create: (nickname, difficultyId) => enter(nickname, difficultyId),
      join: (nickname, code) => enter(nickname, { code }),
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
        // Invalidate before awaiting teardown, including callbacks from an earlier room.
        generation++;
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
