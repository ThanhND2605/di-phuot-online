import { createStore } from 'zustand/vanilla';
import type { SignalRoomState, SignalRoomStore } from './chat-store';
import { createHornStore } from './horn-store';
import { canHonk, HORN_RATE_WINDOW_MS } from '@phuot/shared';

export interface HornSession {
  enabled(): boolean;
  play(gain: number): void;
  distanceTo(userId: string): number | null;
}

// One budget belongs to the player, including offline play and World remounts.
export function createHornClient(
  room: SignalRoomStore | undefined,
  deps: { now(): number; randomUUID(): string; hidden(): boolean },
) {
  const budget = { sentAt: [] as number[] };
  const local = createStore<SignalRoomState>(() => ({
    status: 'idle',
    userId: undefined,
    room: undefined,
    members: [],
    sendSignal: async () => false,
    onSignal: () => () => {},
  }));
  let active: { session: HornSession; horn: ReturnType<typeof createHornStore> } | undefined;
  return {
    limitedUntil(): number {
      return canHonk(budget.sentAt, deps.now())
        ? 0
        : Math.min(...budget.sentAt) + HORN_RATE_WINDOW_MS;
    },
    attach(session: HornSession): () => void {
      active?.horn.dispose();
      const horn = createHornStore(room ?? local, {
        ...deps,
        budget,
        play: (gain) => {
          if (deps.hidden()) return;
          try {
            session.play(gain);
          } catch {
            // Audio device failures must never escape into input or room delivery.
          }
        },
        distanceTo: session.distanceTo,
      });
      const binding = { session, horn };
      active = binding;
      return () => {
        horn.dispose();
        if (active === binding) active = undefined;
      };
    },
    honk() {
      if (!active || deps.hidden() || !active.session.enabled()) return;
      return active.horn.honk();
    },
  };
}
