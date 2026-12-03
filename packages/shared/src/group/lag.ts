import { networkDistanceM, type NetPos } from '../network/position.ts';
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
  loopVisited?: boolean;
}

export function networkLagWarnings(
  network: RoadNetwork,
  origin: NetPos,
  me: NetLagInput,
  friends: readonly NetLagInput[],
  previous: ReadonlyMap<string, number> | ReadonlySet<string>,
  progress?: (pos: NetPos, loopVisited?: boolean) => number,
): Map<string, number> {
  const lengths = new Map(network.segments.map((segment) => [segment.id, segment.lengthM]));
  if (!lengths.has(me.pos.segmentId)) throw new RangeError('Unknown local rider segment');
  const warnings = new Map<string, number>();
  if (friends.length === 0) return warnings;

  const riders = new Map<string, { pos: NetPos; progress: number }>();
  for (const rider of [me, ...friends]) {
    const lengthM = lengths.get(rider.pos.segmentId);
    if (lengthM === undefined) continue;
    // Peer extrapolation can overshoot a dead end before the next packet arrives.
    const pos = { ...rider.pos, distM: Math.min(Math.max(rider.pos.distM, 0), lengthM) };
    let riderProgress: number;
    try {
      riderProgress =
        progress === undefined
          ? networkDistanceM(network, origin, pos)
          : progress(pos, rider.loopVisited ?? false);
    } catch (error) {
      // An unavailable peer must not prevent warnings for the rest of the group.
      if (rider === me) throw error;
      continue;
    }
    const existing = riders.get(rider.userId);
    if (existing === undefined || riderProgress > existing.progress) {
      riders.set(rider.userId, { pos, progress: riderProgress });
    }
  }
  // Map insertion order preserves me-first ties even when duplicate entries are replaced.
  let leader: { userId: string; pos: NetPos; progress: number } | undefined;
  for (const [userId, rider] of riders) {
    if (leader === undefined || rider.progress > leader.progress) leader = { userId, ...rider };
  }
  if (leader === undefined) return warnings;
  for (const [userId, rider] of riders) {
    if (userId === leader.userId) continue;
    // Progress selects the leader; the actual road gap also includes detours along branches.
    // One query per input above and one per retained follower keeps calls within 2 per rider.
    const behindM = networkDistanceM(network, leader.pos, rider.pos);
    if (previous.has(userId) ? behindM >= LAG_CLEAR_M : behindM > LAG_WARN_M) {
      warnings.set(userId, behindM);
    }
  }
  return warnings;
}
