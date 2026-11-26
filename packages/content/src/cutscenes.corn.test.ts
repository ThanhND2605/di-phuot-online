import { describe, expect, it } from 'vitest';
import { cutsceneDurationS, parseCutscene } from '@phuot/shared';

import { cutscenes } from './cutscenes.ts';

const cornScene = cutscenes.find(({ id }) => id === 'ngo-nuong');
if (!cornScene) throw new Error('ngo-nuong cutscene is missing');

describe('roasted corn handoff', () => {
  it('keeps one corn cob in every shot of the six-second scene', () => {
    expect(cutsceneDurationS(cornScene)).toBe(6);
    for (const shot of cornScene.shots) {
      expect(
        shot.actors.filter(({ kind, look }) => kind === 'prop' && look === 'corn-cob'),
      ).toHaveLength(1);
    }
  });

  it('ends each cob track within reach of the player in that shot', () => {
    for (const shot of cornScene.shots) {
      const cob = shot.actors.find(({ look }) => look === 'corn-cob');
      const player = shot.actors.find(({ kind }) => kind === 'rider');
      if (!cob || !player) throw new Error('Corn handoff needs both a cob and a rider');
      const end = cob.keyframes.at(-1)!.position;
      const rider = player.keyframes.at(-1)!.position;
      expect(Math.hypot(end.right - rider.right, end.forward - rider.forward)).toBeLessThanOrEqual(
        0.6,
      );
    }
  });

  it('accepts corn-cob as a valid prop look', () => {
    expect(parseCutscene(cornScene)).toEqual(cornScene);
  });

  it('preserves the grip position when a shot changes', () => {
    // A rebuilt shot must not teleport the cob during the handoff or the first bite.
    for (let i = 1; i < cornScene.shots.length; i++) {
      const previous = cornScene.shots[i - 1]!.actors.find(({ look }) => look === 'corn-cob')!;
      const next = cornScene.shots[i]!.actors.find(({ look }) => look === 'corn-cob')!;
      expect(next.keyframes[0]!.position).toEqual(previous.keyframes.at(-1)!.position);
    }
  });
});
