import type { SignalRoomStore } from './chat-store';

export function createHornStore(
  roomStore: SignalRoomStore,
  deps: {
    now(): number;
    randomUUID(): string;
    play(gain: number): void;
    distanceTo(userId: string): number | null;
  },
): {
  honk(): Promise<'sent' | 'local' | 'rateLimited' | 'failed'>;
  dispose(): void;
} {
  void roomStore;
  void deps;
  throw new Error('not implemented');
}
