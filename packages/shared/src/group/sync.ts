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
  'refueling',
  'resting',
  'walking',
  'waiting-support',
  'support-ride',
  'finished',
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
    passengerId: z.uuid().optional(),
    tandemEpoch: z.number().int().nonnegative().optional(),
    passengerLoadKg: z.number().finite().min(0).max(200).optional(),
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
    loopVisited: z.boolean().optional(),
    dir: z.union([z.literal(1), z.literal(-1)]).optional(),
    x: z.number().finite().optional(),
    y: z.number().finite().optional(),
    headingRad: z.number().finite().optional(),
    activity: z.enum(GROUP_ACTIVITIES).optional(),
    crashTier: z.enum(['light', 'scrape', 'heavy']).optional(),
  })
  .strict()
  .superRefine((snapshot, ctx) => {
    if (
      snapshot.passengerLoadKg !== undefined &&
      (snapshot.tandemEpoch === undefined || snapshot.passengerId !== undefined)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['passengerLoadKg'],
        message: 'Load requires the passenger role and epoch',
      });
    }
    if (snapshot.passengerId !== undefined && snapshot.tandemEpoch === undefined) {
      ctx.addIssue({ code: 'custom', path: ['tandemEpoch'], message: 'Passenger requires epoch' });
    }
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
  return motion.distM + ((motion.dir ?? 1) * motion.speedMps * SPEED_SCALE * elapsedMs) / 1000;
}

function normalizeHeading(angle: number): number {
  const wrapped = Math.atan2(Math.sin(angle), Math.cos(angle));
  return wrapped <= -Math.PI ? Math.PI : wrapped;
}

function predictWorld(motion: RideMotion, elapsedMs: number): { x: number; y: number } | undefined {
  if (motion.x === undefined || motion.y === undefined) return undefined;
  const distanceM = (motion.speedMps * SPEED_SCALE * elapsedMs) / 1000;
  // World heading already describes travel direction, including when reversing on a segment.
  const heading = motion.headingRad ?? 0;
  return {
    x: motion.x + Math.sin(heading) * distanceM,
    y: motion.y + Math.cos(heading) * distanceM,
  };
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
  const before = last.motion;
  if (
    current.segmentId !== before.segmentId ||
    current.dir !== before.dir ||
    current.activity !== before.activity ||
    current.crashTier !== before.crashTier
  )
    return true;
  if (
    current.headingRad !== undefined &&
    before.headingRad !== undefined &&
    Math.abs(normalizeHeading(current.headingRad - before.headingRad)) > SYNC_HEADING_ERROR_RAD
  )
    return true;
  const predicted = predictWorld(before, elapsedMs);
  if (
    predicted !== undefined &&
    current.x !== undefined &&
    current.y !== undefined &&
    Math.hypot(current.x - predicted.x, current.y - predicted.y) > SYNC_DIST_ERROR_M
  )
    return true;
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
      const samePositionFrame = a.segmentId === b.segmentId && a.dir === b.dir;
      // A branch switch cannot interpolate segment-local distance across unrelated origins.
      const position = ratio < 0.5 ? a : b;
      const heading =
        a.headingRad === undefined
          ? b.headingRad
          : b.headingRad === undefined
            ? a.headingRad
            : a.headingRad + normalizeHeading(b.headingRad - a.headingRad) * ratio;
      return {
        ...a,
        segmentId: position.segmentId,
        dir: position.dir,
        distM: Math.max(
          0,
          samePositionFrame ? a.distM + (b.distM - a.distM) * ratio : position.distM,
        ),
        lateralM: a.lateralM + (b.lateralM - a.lateralM) * ratio,
        speedMps: a.speedMps + (b.speedMps - a.speedMps) * ratio,
        leanRad: a.leanRad + (b.leanRad - a.leanRad) * ratio,
        ...(a.x !== undefined && a.y !== undefined && b.x !== undefined && b.y !== undefined
          ? { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio }
          : {}),
        ...(heading === undefined ? {} : { headingRad: normalizeHeading(heading) }),
      };
    }
    left = right;
  }

  // A missing peer must stop advancing after a bounded prediction window.
  const elapsedMs = Math.min(t - left.atMs, SYNC_MAX_EXTRAPOLATE_MS);
  return {
    ...left.motion,
    ...predictWorld(left.motion, elapsedMs),
    distM: Math.max(0, predictDistM(left.motion, elapsedMs)),
  };
}
