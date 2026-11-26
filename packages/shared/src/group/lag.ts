import type { NetPos } from '../network/position.ts';
import type { RoadNetwork } from '../network/schema.ts';

export const LAG_WARN_M = 2000;
export const LAG_CLEAR_M = 1800;

export interface LagInput {
  userId: string;
  distM: number;
}

export function lagWarnings(
  me: LagInput,
  friends: readonly LagInput[],
  previous: ReadonlySet<string>,
): Set<string> {
  const warnings = new Set<string>();
  if (friends.length === 0) return warnings;

  // Multiple presence entries for one rider must not create a false lag warning.
  const distances = new Map<string, number>([[me.userId, me.distM]]);
  for (const friend of friends) {
    const existing = distances.get(friend.userId);
    distances.set(friend.userId, Math.max(existing ?? friend.distM, friend.distM));
  }
  const leader = Math.max(...distances.values());
  for (const [userId, distM] of distances) {
    const gap = leader - distM;
    // Different entry and exit thresholds prevent flicker near the warning boundary.
    if (gap > 0 && (previous.has(userId) ? gap >= LAG_CLEAR_M : gap > LAG_WARN_M)) {
      warnings.add(userId);
    }
  }
  return warnings;
}

export interface NetLagInput {
  userId: string;
  pos: NetPos;
}

export function networkLagWarnings(
  network: RoadNetwork,
  origin: NetPos,
  me: NetLagInput,
  friends: readonly NetLagInput[],
  previous: ReadonlyMap<string, number> | ReadonlySet<string>,
): Map<string, number> {
  // Acceptance-test stub: keep the public contract without implementing E5 yet.
  void network;
  void origin;
  void me;
  void friends;
  void previous;
  throw new Error('not implemented');
}
