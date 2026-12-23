import { directedSampleAt, type NetworkSegment, type RideMotion } from '@phuot/shared';
import type { FriendRide } from './group-ride-sync';

type Position = Pick<RideMotion, 'distM' | 'lateralM' | 'segmentId' | 'dir' | 'x' | 'y'>;

function worldPoint(motion: Position, segments: readonly NetworkSegment[]) {
  if (motion.x !== undefined && motion.y !== undefined) {
    return Number.isFinite(motion.x) && Number.isFinite(motion.y)
      ? { x: motion.x, y: motion.y }
      : null;
  }
  const segment = segments.find(({ id }) => id === motion.segmentId);
  if (!segment || !Number.isFinite(motion.distM) || !Number.isFinite(motion.lateralM)) return null;
  try {
    const point = directedSampleAt(segment.points, motion.distM, motion.dir ?? 1);
    const x = point.x + Math.cos(point.headingRad) * motion.lateralM;
    const y = point.y - Math.sin(point.headingRad) * motion.lateralM;
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  } catch {
    return null;
  }
}

export function hornDistanceTo(
  userId: string,
  self: Position,
  friends: readonly Pick<FriendRide, 'userId' | 'motion'>[],
  segments: readonly NetworkSegment[],
  partnerId?: string,
): number | null {
  if (userId === partnerId) return 0;
  const friend =
    friends.find((friend) => friend.userId === userId) ??
    friends.find((friend) => friend.motion.passengerId === userId);
  if (!friend) return null;
  const a = worldPoint(self, segments);
  const b = worldPoint(friend.motion, segments);
  return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null;
}
