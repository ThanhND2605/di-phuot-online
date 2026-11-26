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
}): { activity: GroupActivity; crashTier?: CrashTier } {
  void input;
  throw new Error('not implemented');
}
