import { z } from 'zod';
import { SPEED_SCALE } from '../ride/motorbike.ts';

export const GROUP_ACTIVITIES = [
  'riding',
  'crash',
  'rescue',
  'eating',
  'repairing',
  'sleeping',
  'first-aid',
  'photo',
  'busy',
] as const;
export type GroupActivity = (typeof GROUP_ACTIVITIES)[number];

export const SYNC_HEADING_ERROR_RAD = 0.15;
export const SYNC_MIN_INTERVAL_MS = 200;
export const SYNC_HEARTBEAT_MS = 3000;
export const SYNC_DIST_ERROR_M = 2;
export const SYNC_LATERAL_ERROR_M = 0.3;
export const SYNC_SPEED_ERROR_MPS = 1;
export const SYNC_INTERP_DELAY_MS = 250;
export const SYNC_MAX_EXTRAPOLATE_MS = 4000;
export const SYNC_TRACK_RESET_MS = 6000;
export const SYNC_BUFFER_SIZE = 10;

export const RideSnapshotSchema = z
  .object({
    userId: z.uuid(),
    seq: z.number().int().nonnegative(),
    distM: z.number().finite().nonnegative(),
    lateralM: z.number().finite(),
    speedMps: z.number().finite().nonnegative(),
    leanRad: z.number().finite(),
    segmentId: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .optional(),
    dir: z.union([z.literal(1), z.literal(-1)]).optional(),
    x: z.number().finite().optional(),
    y: z.number().finite().optional(),
    headingRad: z.number().finite().optional(),
    activity: z.enum(GROUP_ACTIVITIES).optional(),
    crashTier: z.enum(['light', 'scrape', 'heavy']).optional(),
  })
  .strict()
  .superRefine((snapshot, ctx) => {
    if ((snapshot.crashTier !== undefined) !== (snapshot.activity === 'crash')) {
      ctx.addIssue({
        code: 'custom',
        path: ['crashTier'],
        message: 'Crash activity requires exactly one crash tier',
      });
    }
    if ((snapshot.x !== undefined) !== (snapshot.y !== undefined)) {
      ctx.addIssue({ code: 'custom', path: ['y'], message: 'World coordinates must be paired' });
    }
    if ((snapshot.segmentId !== undefined) !== (snapshot.dir !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['dir'],
        message: 'Segment and direction must be paired',
      });
    }
  });

export type RideSnapshot = z.infer<typeof RideSnapshotSchema>;
export type RideMotion = Omit<RideSnapshot, 'userId' | 'seq'>;

export interface TrackSample {
  atMs: number;
  seq: number;
  motion: RideMotion;
}

export type Track = readonly TrackSample[];

export function predictDistM(
  motion: { distM: number; speedMps: number; dir?: 1 | -1 },
  elapsedMs: number,
): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    throw new RangeError('Elapsed time must be finite and nonnegative');
  }
  // Match the simulation's distance scale so constant speed needs only heartbeats.
  return motion.distM + (motion.speedMps * SPEED_SCALE * elapsedMs) / 1000;
}

export function shouldSend(
  last: { motion: RideMotion; atMs: number } | undefined,
  current: RideMotion,
  nowMs: number,
): boolean {
  if (last === undefined) return true;
  const elapsedMs = nowMs - last.atMs;
  // Rate limiting comes first, including when the local clock moves backwards.
  if (elapsedMs < SYNC_MIN_INTERVAL_MS) return false;
  if (elapsedMs >= SYNC_HEARTBEAT_MS) return true;
  return (
    Math.abs(current.distM - predictDistM(last.motion, elapsedMs)) > SYNC_DIST_ERROR_M ||
    Math.abs(current.lateralM - last.motion.lateralM) > SYNC_LATERAL_ERROR_M ||
    Math.abs(current.speedMps - last.motion.speedMps) > SYNC_SPEED_ERROR_MPS
  );
}

export function pushSample(track: Track, sample: TrackSample): Track {
  let latestAtMs = -Infinity;
  let stale = false;
  for (const entry of track) {
    latestAtMs = Math.max(latestAtMs, entry.atMs);
    if (entry.seq >= sample.seq) stale = true;
  }
  // Reloads restart seq at 0; a live track's 3 s heartbeats prevent this long silence.
  if (sample.atMs - latestAtMs > SYNC_TRACK_RESET_MS) return [sample];
  // Sequence order rejects stale packets even if their local receipt time is newer.
  const next = stale ? [...track] : [...track, sample];
  return next.sort((a, b) => a.atMs - b.atMs).slice(-SYNC_BUFFER_SIZE);
}

export function sampleTrack(track: Track, nowMs: number): RideMotion | null {
  let left = track[0];
  if (left === undefined) return null;
  const t = nowMs - SYNC_INTERP_DELAY_MS;
  if (t <= left.atMs) return { ...left.motion, distM: Math.max(0, left.motion.distM) };

  for (const right of track.slice(1)) {
    // Advance through equal receipt times to prefer the later packet without dividing by zero.
    if (t < right.atMs) {
      const ratio = (t - left.atMs) / (right.atMs - left.atMs);
      const a = left.motion;
      const b = right.motion;
      return {
        distM: Math.max(0, a.distM + (b.distM - a.distM) * ratio),
        lateralM: a.lateralM + (b.lateralM - a.lateralM) * ratio,
        speedMps: a.speedMps + (b.speedMps - a.speedMps) * ratio,
        leanRad: a.leanRad + (b.leanRad - a.leanRad) * ratio,
      };
    }
    left = right;
  }

  // A missing peer must stop advancing after a bounded prediction window.
  return {
    ...left.motion,
    distM: Math.max(0, predictDistM(left.motion, Math.min(t - left.atMs, SYNC_MAX_EXTRAPOLATE_MS))),
  };
}
