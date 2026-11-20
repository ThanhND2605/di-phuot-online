import { z } from 'zod';
import { PhotoSlugSchema } from '../photo/schema.ts';

export const GROUP_PHOTO_RADIUS_M = 60;
export const GROUP_PHOTO_COUNTDOWN_MS = 3000;
export const GROUP_PHOTO_COOLDOWN_MS = 10000;
export const GROUP_PHOTO_POSING_TIMEOUT_MS = 60000;
export const POSE_REPEAT_MS = 3000;

export const GroupPhotoSchema = z
  .object({
    id: z.uuid(),
    userId: z.uuid(),
    action: z.enum(['open', 'shoot', 'cancel']),
  })
  .strict();

export const PoseSignalSchema = z
  .object({
    userId: z.uuid(),
    poseId: PhotoSlugSchema.nullable(),
    readyFor: z.uuid().nullable(),
  })
  .strict();

export type GroupPhoto = z.infer<typeof GroupPhotoSchema>;
export type PoseSignal = z.infer<typeof PoseSignalSchema>;

export type GroupPhotoPhase =
  | { kind: 'idle' }
  | { kind: 'posing'; id: string; openedAtMs: number }
  | { kind: 'countdown'; id: string; startedAtMs: number };

export type GroupPhotoEvent = { type: 'open' | 'shoot' | 'cancel'; id: string } | { type: 'tick' };

export function groupPhotoStep(
  phase: GroupPhotoPhase,
  event: GroupPhotoEvent,
  nowMs: number,
): { phase: GroupPhotoPhase; capture: boolean } {
  if (phase.kind === 'countdown') {
    // Late broadcasts must not restart the countdown or prevent the pending capture.
    if (event.type === 'tick' && countdownSeconds(phase.startedAtMs, nowMs) === 0) {
      return { phase: { kind: 'idle' }, capture: true };
    }
    return { phase, capture: false };
  }

  switch (event.type) {
    case 'open':
      // Echoes must not extend a session indefinitely when its cancel packet is lost.
      if (phase.kind === 'posing' && phase.id === event.id) break;
      return {
        phase: { kind: 'posing', id: event.id, openedAtMs: nowMs },
        capture: false,
      };
    case 'shoot':
      // Broadcast can lose open, so shooting cannot require a matching posing session.
      return {
        phase: { kind: 'countdown', id: event.id, startedAtMs: nowMs },
        capture: false,
      };
    case 'cancel':
      if (phase.kind === 'posing' && phase.id === event.id) {
        return { phase: { kind: 'idle' }, capture: false };
      }
      break;
    case 'tick':
      // Signed elapsed time keeps clock rollback from expiring the session early.
      if (phase.kind === 'posing' && nowMs - phase.openedAtMs >= GROUP_PHOTO_POSING_TIMEOUT_MS) {
        return { phase: { kind: 'idle' }, capture: false };
      }
      break;
  }
  return { phase, capture: false };
}

export function groupPhotoPoseLocked(phase: GroupPhotoPhase, ready: boolean): boolean {
  return ready && phase.kind !== 'idle';
}

export function groupPhotoReadyCount(
  memberIds: readonly string[],
  hostId: string,
  readyFor: ReadonlyMap<string, string>,
  sessionId: string,
): { ready: number; total: number } {
  let ready = 0;
  let total = 0;
  // Presence is authoritative because readiness can outlive a member's departure.
  for (const memberId of memberIds) {
    if (memberId === hostId) continue;
    total += 1;
    if (readyFor.get(memberId) === sessionId) ready += 1;
  }
  return { ready, total };
}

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
