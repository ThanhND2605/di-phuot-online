import { useSyncExternalStore } from 'react';
import type { DuoOffer, DuoState, LobbyMember, RhythmJudgement } from '@phuot/shared';
import type { SignalRoomStore } from './chat-store';
import { createDuoStore, type DuoStore } from './duo-store';
import { getRoomStore } from './room-client';

const NOBODY: readonly LobbyMember[] = [];

export interface DuoClient {
  getState(): DuoState | null;
  members(): readonly LobbyMember[];
  subscribe(listener: () => void): () => void;
  /** Trả về mã ván vừa mở, undefined khi không mời được. */
  invite(offer: DuoOffer): string | undefined;
  /** false khi lời mời đã hết hạn hoặc bị huỷ trước khi kịp bấm. */
  accept(roundId: string): boolean;
  judged(judged: readonly RhythmJudgement[]): void;
  /** Chỉ rời đúng ván của mình, nên dọn dẹp tới trễ không phá ván mới mở sau đó. */
  leaveRound(roundId: string): void;
}

export function createDuoClient(
  room: SignalRoomStore | undefined,
  deps: { now(): number; randomUUID(): string },
): DuoClient {
  let store: DuoStore | undefined;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  // Người chơi một mình không vào phòng nào, nên chưa có gì để nghe hay để gửi.
  const ensure = () => {
    if (store || !room || room.getState().status !== 'started') return;
    store = createDuoStore(room, deps);
    store.subscribe(notify);
  };
  ensure();
  room?.subscribe((state, previous) => {
    const had = store !== undefined;
    ensure();
    if (!had && store) notify();
    else if (state.members !== previous.members) notify();
  });
  const phase = () => store?.getState().duo?.phase;
  const owns = (roundId: string) => {
    const current = phase();
    return current !== undefined && current.kind !== 'idle' && current.roundId === roundId;
  };

  return {
    getState: () => store?.getState().duo ?? null,
    members: () => room?.getState().members ?? NOBODY,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    invite: (offer) => {
      if (phase()?.kind !== 'idle') return undefined;
      store?.invite(offer);
      const current = phase();
      return current && current.kind !== 'idle' ? current.roundId : undefined;
    },
    accept: (roundId) => {
      store?.accept(roundId);
      return owns(roundId);
    },
    judged: (judged) => store?.judged(judged),
    leaveRound: (roundId) => {
      if (owns(roundId)) store?.leave();
    },
  };
}

let client: DuoClient | undefined;
export function getDuoClient(): DuoClient {
  client ??= createDuoClient(getRoomStore(), {
    now: Date.now,
    randomUUID: () => crypto.randomUUID(),
  });
  return client;
}

export function useDuo(): DuoState | null {
  const duo = getDuoClient();
  return useSyncExternalStore(duo.subscribe, duo.getState);
}

export function useDuoMembers(): readonly LobbyMember[] {
  const duo = getDuoClient();
  return useSyncExternalStore(duo.subscribe, duo.members);
}
