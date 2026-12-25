import { canHonk, HORN_RATE_WINDOW_MS } from '@phuot/shared';

export interface WaveSession {
  enabled(): boolean;
  wave(): void;
}

/** The rider's own wave. It shares the horn's rhythm but has its own budget and stays local. */
export function createWaveClient(deps: { now(): number; hidden(): boolean }) {
  let sentAt: number[] = [];
  let active: WaveSession | undefined;
  const limitedUntil = (): number =>
    canHonk(sentAt, deps.now()) ? 0 : Math.min(...sentAt) + HORN_RATE_WINDOW_MS;
  return {
    limitedUntil,
    attach(session: WaveSession): () => void {
      active = session;
      return () => {
        if (active === session) active = undefined;
      };
    },
    send(): boolean {
      if (!active || deps.hidden() || !active.enabled() || limitedUntil()) return false;
      const now = deps.now();
      sentAt = [...sentAt.filter((at) => at > now - HORN_RATE_WINDOW_MS), now];
      active.wave();
      return true;
    },
  };
}

let client: ReturnType<typeof createWaveClient> | undefined;
export function getWaveClient(): ReturnType<typeof createWaveClient> {
  client ??= createWaveClient({
    now: Date.now,
    hidden: () => document.visibilityState === 'hidden',
  });
  return client;
}
