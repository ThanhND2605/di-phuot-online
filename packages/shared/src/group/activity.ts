import type { CutsceneGroupActivity } from '../cutscene/schema.ts';
import type { CrashTier } from '../sim/crash.ts';
import type { GroupActivity } from './sync.ts';

export function rideActivity(input: {
  crashTier: CrashTier | null;
  rescue: boolean;
  cutsceneActivity: CutsceneGroupActivity | null;
  cutscene: boolean;
  photo: boolean;
  paused: boolean;
  finished?: boolean;
}): { activity: GroupActivity; crashTier?: CrashTier } {
  // Completion supersedes transient states so peers no longer see an active injury.
  if (input.finished) return { activity: 'finished' };
  // Rescue supersedes the injury; only an active crash carries a tier to peers.
  if (input.rescue) return { activity: 'rescue' };
  if (input.crashTier !== null) return { activity: 'crash', crashTier: input.crashTier };
  if (input.cutscene) return { activity: input.cutsceneActivity ?? 'busy' };
  if (input.photo) return { activity: 'photo' };
  if (input.paused) return { activity: 'busy' };
  return { activity: 'riding' };
}
