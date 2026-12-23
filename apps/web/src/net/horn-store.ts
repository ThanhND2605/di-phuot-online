import type { SignalRoomStore } from './chat-store';
import { canHonk, hornGainAt, HornSignalSchema, HORN_RATE_WINDOW_MS } from '@phuot/shared';

export function createHornStore(
  roomStore: SignalRoomStore,
  deps: {
    now(): number;
    randomUUID(): string;
    play(gain: number): void;
    distanceTo(userId: string): number | null;
    budget?: { sentAt: number[] };
  },
): {
  honk(): Promise<'sent' | 'local' | 'rateLimited' | 'failed'>;
  dispose(): void;
} {
  let disposed = false;
  const budget = deps.budget ?? { sentAt: [] };
  const received = new Map<string, { id: string; atMs: number }[]>();

  function prune(now: number): void {
    const cutoff = now - HORN_RATE_WINDOW_MS;
    budget.sentAt = budget.sentAt.filter((at) => at > cutoff);
    const { members } = roomStore.getState();
    for (const [userId, entries] of received) {
      const recent = entries.filter(({ atMs }) => atMs > cutoff);
      if (recent.length === 0 || !members.some((member) => member.userId === userId)) {
        received.delete(userId);
      } else received.set(userId, recent);
    }
  }

  const offSignal = roomStore.getState().onSignal((kind, data) => {
    if (disposed || kind !== 'horn') return;
    const parsed = HornSignalSchema.safeParse(data);
    if (!parsed.success) return;
    const room = roomStore.getState();
    const { id, userId } = parsed.data;
    if (
      room.status !== 'started' ||
      userId === room.userId ||
      !room.members.some((member) => member.userId === userId)
    )
      return;
    const now = deps.now();
    prune(now);
    for (const entries of received.values()) {
      if (entries.some((entry) => entry.id === id)) return;
    }
    const entries = received.get(userId) ?? [];
    if (
      !canHonk(
        entries.map(({ atMs }) => atMs),
        now,
      )
    )
      return;
    // Retain only accepted IDs: at most three per current member in the 5 s window.
    entries.push({ id, atMs: now });
    received.set(userId, entries);
    let gain: number;
    try {
      gain = hornGainAt(deps.distanceTo(userId));
    } catch {
      return;
    }
    if (gain > 0) deps.play(gain);
  });
  const offRoom = roomStore.subscribe((room, previous) => {
    if (disposed) return;
    if (
      room.status === 'idle' ||
      room.room?.code !== previous.room?.code ||
      room.userId !== previous.userId
    ) {
      if (!deps.budget) budget.sentAt = [];
      received.clear();
    } else prune(deps.now());
  });

  return {
    honk: async () => {
      if (disposed) return 'local';
      const now = deps.now();
      prune(now);
      if (!canHonk(budget.sentAt, now)) return 'rateLimited';
      // Reserve before playback and transport so concurrent calls share the same budget.
      budget.sentAt.push(now);
      deps.play(1);
      const room = roomStore.getState();
      if (
        room.status !== 'started' ||
        !room.members.some((member) => member.userId === room.userId)
      )
        return 'local';
      try {
        const sent = await room.sendSignal('horn', {
          id: deps.randomUUID(),
          userId: room.userId,
        });
        return sent ? 'sent' : 'failed';
      } catch {
        return 'failed';
      }
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      offSignal();
      offRoom();
      if (!deps.budget) budget.sentAt = [];
      received.clear();
    },
  };
}
