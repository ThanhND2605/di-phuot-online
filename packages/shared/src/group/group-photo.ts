import { z } from 'zod';
import { PhotoSlugSchema } from '../photo/schema.ts';

export const GROUP_PHOTO_RADIUS_M = 60;
export const GROUP_PHOTO_COUNTDOWN_MS = 3000;
export const GROUP_PHOTO_COOLDOWN_MS = 10000;
export const POSE_REPEAT_MS = 3000;

export const GroupPhotoSchema = z
  .object({
    id: z.uuid(),
    userId: z.uuid(),
  })
  .strict();

export const PoseSignalSchema = z
  .object({
    userId: z.uuid(),
    poseId: PhotoSlugSchema.nullable(),
  })
  .strict();

export type GroupPhoto = z.infer<typeof GroupPhotoSchema>;
export type PoseSignal = z.infer<typeof PoseSignalSchema>;

export function groupPhotoJoin(input: {
  selfUserId: string;
  hostId: string;
  senderId: string;
  selfDistM: number;
  hostDistM: number | undefined;
  busy: boolean;
}): 'join' | 'notHost' | 'busy' | 'tooFar' {
  // Reject stale or non-host signals before considering any local UI state.
  if (input.senderId !== input.hostId) return 'notHost';
  if (input.busy) return 'busy';
  // The host can participate before its own presence position becomes available.
  if (input.selfUserId === input.hostId) return 'join';
  if (
    input.hostDistM === undefined ||
    Math.abs(input.selfDistM - input.hostDistM) > GROUP_PHOTO_RADIUS_M
  ) {
    return 'tooFar';
  }
  return 'join';
}

export function countdownSeconds(startedAtMs: number, nowMs: number): number {
  // Clock rollback must not extend the displayed countdown beyond its initial duration.
  const elapsedMs = Math.max(0, nowMs - startedAtMs);
  return Math.max(0, Math.ceil((GROUP_PHOTO_COUNTDOWN_MS - elapsedMs) / 1000));
}
