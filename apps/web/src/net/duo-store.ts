import {
  createDuo,
  DuoMessageSchema,
  stepDuo,
  type DuoEvent,
  type DuoMessage,
  type DuoOffer,
  type DuoState,
  type RhythmJudgement,
} from '@phuot/shared';
import type { SignalRoomStore } from './chat-store';

export interface DuoStoreState {
  /** null khi không ở phòng đã bắt đầu chuyến đi hoặc chưa có userId. */
  duo: DuoState | null;
}

export interface DuoStore {
  getState(): DuoStoreState;
  subscribe(listener: (state: DuoStoreState) => void): () => void;
  invite(offer: DuoOffer): void;
  accept(roundId: string): void;
  leave(): void;
  judged(judged: readonly RhythmJudgement[]): void;
  dispose(): void;
}

const TICK_MS = 1000;

/** Lớp mỏng quanh stepDuo: mọi luật chơi đôi nằm ở shared, ở đây chỉ nối phòng, đồng hồ và mạng. */
export function createDuoStore(
  room: SignalRoomStore,
  deps: { now(): number; randomUUID(): string },
): DuoStore {
  let disposed = false;
  let duo: DuoState | null = null;
  let snapshot: DuoStoreState = { duo };
  let roomKey: string | null = null;
  let knownMembers = room.getState().members;
  let sentResults: { roundId: string; length: number } | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const listeners = new Set<(state: DuoStoreState) => void>();

  const post = (message: DuoMessage) => {
    // Kênh có thể đã đóng hoặc từ chối: tin kế tiếp mang cả chuỗi cũ nên mất một tin không sao.
    try {
      void Promise.resolve(room.getState().sendSignal('duo', message)).catch(() => undefined);
    } catch {
      // sendSignal ném đồng bộ cũng không được làm hỏng ván chơi.
    }
  };

  const notify = () => {
    for (const listener of [...listeners]) {
      if (!disposed && listeners.has(listener)) listener(snapshot);
    }
  };

  const syncTimer = () => {
    const needed = duo !== null && (duo.phase.kind !== 'idle' || duo.invites.length > 0);
    if (needed && timer === null) timer = setInterval(() => apply({ type: 'tick' }), TICK_MS);
    else if (!needed && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };

  // Ghi state trước khi gửi: transport cục bộ phát tin ngay trong lúc gửi nên có thể quay lại đây.
  const commit = (next: DuoState | null) => {
    duo = next;
    snapshot = { duo };
    syncTimer();
    notify();
  };

  function apply(event: DuoEvent) {
    if (disposed || duo === null) return;
    const step = stepDuo(duo, event, deps.now());
    if (step.state !== duo) commit(step.state);
    step.send.forEach(post);
  }

  const syncRoom = () => {
    if (disposed) return;
    const current = room.getState();
    const key =
      current.status === 'started' && current.userId !== undefined && current.room !== undefined
        ? `${current.room.code}\n${current.userId}`
        : null;
    if (key !== roomKey) {
      roomKey = key;
      knownMembers = current.members;
      sentResults = null;
      const next = key === null || current.userId === undefined ? null : createDuo(current.userId);
      if (next !== null || duo !== null) commit(next);
      return;
    }
    if (current.members !== knownMembers) {
      knownMembers = current.members;
      apply({ type: 'members', ids: current.members.map(({ userId }) => userId) });
    }
  };

  const offSignal = room.getState().onSignal((kind, data) => {
    if (disposed || kind !== 'duo' || duo === null) return;
    const parsed = DuoMessageSchema.safeParse(data);
    if (!parsed.success) return;
    const { from } = parsed.data;
    if (from === duo.me || !room.getState().members.some(({ userId }) => userId === from)) return;
    apply({ type: 'receive', message: parsed.data });
  });
  const offRoom = room.subscribe(syncRoom);
  syncRoom();

  return {
    getState: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    invite: (offer) => {
      if (duo?.phase.kind !== 'idle') return;
      apply({ type: 'invite', roundId: deps.randomUUID(), offer });
    },
    accept: (roundId) => apply({ type: 'accept', roundId }),
    leave: () => apply({ type: 'leave' }),
    judged: (judged) => {
      if (disposed || duo === null || duo.phase.kind !== 'playing') return;
      const { roundId } = duo.phase;
      const before = sentResults?.roundId === roundId ? sentResults.length : 0;
      // Chỉ gửi khi chuỗi dài thêm, để gọi mỗi khung hình không gửi trùng.
      if (judged.length <= before) return;
      const step = stepDuo(duo, { type: 'judged', judged }, deps.now());
      if (step.send.length === 0) return;
      sentResults = { roundId, length: judged.length };
      step.send.forEach(post);
    },
    dispose: () => {
      if (disposed) return;
      // Lời chào cuối không ghi vào state: sau dispose không ai còn được thông báo.
      const goodbye = duo === null ? [] : stepDuo(duo, { type: 'leave' }, deps.now()).send;
      disposed = true;
      if (timer !== null) clearInterval(timer);
      timer = null;
      listeners.clear();
      offSignal();
      offRoom();
      goodbye.forEach(post);
    },
  };
}
